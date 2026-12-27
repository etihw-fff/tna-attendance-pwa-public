import { runBestEffort } from './bestEffort';
import { assertManagementSchemaReady } from './db/managementSchema';
import { readRequiredDbNonEmptyString } from './db/rowValues';
import { ApiError } from './http';
import { createId } from './id';
import type { DbClient, DbExecutor } from './db/types';
import { readCompanyDeleteState, readCompanyStatus } from './companyGeneration';

const LEASE_MS = 2 * 60 * 1000;
const MAX_LEASE_MS = 15 * 60 * 1000;

export type CompanyWriteLease = { id: string };
type CompanyActorType = 'host' | 'user';

export type CompanyWriteLeaseOptions = {
  companyId: string;
  actorType?: CompanyActorType | null;
  actorId?: string | null;
  sessionId?: string | null;
  purpose?: string;
  leaseMs?: number;
  expectedCompanyGenerationId?: string;
  allowInactive?: boolean;
  now?: number;
};

const clampLeaseMs = (leaseMs: number): number =>
  Math.max(1_000, Math.min(MAX_LEASE_MS, leaseMs));

export const deleteExpiredCompanyWriteLeases = async (
  db: DbExecutor,
  now = Date.now(),
): Promise<number> => {
  const result = await db.execute({
    sql: 'DELETE FROM company_write_leases WHERE expires_at <= ?',
    args: [now],
  });
  return result.rowsAffected;
};

export const acquireCompanyWriteLease = async (
  db: DbClient,
  {
    companyId,
    actorType = null,
    actorId = null,
    sessionId = null,
    purpose = 'company.write',
    leaseMs = LEASE_MS,
    expectedCompanyGenerationId = '',
    allowInactive = false,
    now = Date.now(),
  }: CompanyWriteLeaseOptions,
): Promise<CompanyWriteLease> => {
  await assertManagementSchemaReady(db);
  const tx = await db.transaction('write');
  let committed = false;
  try {
    await deleteExpiredCompanyWriteLeases(tx, now);
    const company = (
      await tx.execute({
        sql: 'SELECT status, generation_id, delete_state FROM companies WHERE id = ? LIMIT 1',
        args: [companyId],
      })
    ).rows[0];
    if (!company)
      throw new ApiError(404, '会社が見つかりません', 'company_not_found');
    const companyStatus = readCompanyStatus(company.status);
    const companyGenerationId = readRequiredDbNonEmptyString(
      company.generation_id,
      'companies.generation_id',
    );
    const companyDeleteState = readCompanyDeleteState(company.delete_state);
    if (companyDeleteState !== null) {
      throw new ApiError(
        423,
        '会社削除処理が未完了です。削除を再実行するか、完了後に操作してください',
        'company_delete_in_progress',
      );
    }
    if (
      expectedCompanyGenerationId &&
      companyGenerationId !== expectedCompanyGenerationId
    ) {
      throw new ApiError(
        409,
        '会社状態が変更されています。再読み込みしてからやり直してください',
        'company_generation_mismatch',
      );
    }
    if (!allowInactive && companyStatus !== 'active')
      throw new ApiError(
        403,
        'この会社は現在利用できません',
        'company_suspended',
      );
    if (actorType === 'host' || actorType === 'user') {
      const table = actorType === 'host' ? 'hosts' : 'users';
      const actor = (
        await tx.execute({
          sql: `SELECT id FROM ${table} WHERE id = ? AND company_id = ? AND is_active = 1 LIMIT 1`,
          args: [actorId, companyId],
        })
      ).rows[0];
      if (!actor)
        throw new ApiError(
          401,
          '利用者状態が変更されました。再ログインしてください',
          'session_actor_inactive',
        );
      if (sessionId) {
        const currentSession = (
          await tx.execute({
            sql: `SELECT s.id
                FROM sessions s
                WHERE s.id = ?
                  AND s.company_id = ?
                  AND s.actor_type = ?
                  AND s.actor_id = ?
                  AND s.revoked_at IS NULL
                  AND s.expires_at > ?
                LIMIT 1`,
            args: [sessionId, companyId, actorType, actorId, now],
          })
        ).rows[0];
        if (!currentSession)
          throw new ApiError(
            401,
            'ログイン状態が変更されました。再ログインしてください',
            'session_state_changed',
          );
      }
    }
    const leaseId = createId('write_lease');
    const expiresAt = now + clampLeaseMs(leaseMs);
    await tx.execute({
      sql: `INSERT INTO company_write_leases(id,company_id,actor_type,actor_id,purpose,expires_at,created_at)
            VALUES(?,?,?,?,?,?,?)`,
      args: [
        leaseId,
        companyId,
        actorType,
        actorId,
        purpose.slice(0, 100),
        expiresAt,
        now,
      ],
    });
    await tx.commit();
    committed = true;
    return { id: leaseId };
  } finally {
    if (!committed) {
      await runBestEffort('company_write_lease_acquire_rollback_failed', () =>
        tx.rollback(),
      );
    }
    tx.close();
  }
};

export const releaseCompanyWriteLease = async (
  db: DbExecutor,
  leaseId: string,
): Promise<void> => {
  if (!leaseId) return;
  await db.execute({
    sql: 'DELETE FROM company_write_leases WHERE id = ?',
    args: [leaseId],
  });
};

export const withCompanyWriteLease = async <T>(
  db: DbClient,
  options: CompanyWriteLeaseOptions,
  action: () => Promise<T>,
  {
    releaseFailureEvent = 'company_write_lease_release_failed',
    releaseFailureDetails = {},
  }: {
    releaseFailureEvent?: string;
    releaseFailureDetails?: Record<string, unknown>;
  } = {},
): Promise<T> => {
  const lease = await acquireCompanyWriteLease(db, options);
  try {
    return await action();
  } finally {
    await runBestEffort(
      releaseFailureEvent,
      () => releaseCompanyWriteLease(db, lease.id),
      { ...releaseFailureDetails, leaseId: lease.id },
    );
  }
};

export const assertNoActiveCompanyWriteLeases = async (
  db: DbExecutor,
  companyId: string,
  {
    actorType = null,
    actorId = null,
    now = Date.now(),
  }: {
    actorType?: CompanyActorType | null;
    actorId?: string | null;
    now?: number;
  } = {},
): Promise<void> => {
  await deleteExpiredCompanyWriteLeases(db, now);
  const clauses = ['company_id = ?', 'expires_at > ?'];
  const args: Array<string | number> = [companyId, now];
  if (actorType) {
    clauses.push('actor_type = ?');
    args.push(actorType);
  }
  if (actorId) {
    clauses.push('actor_id = ?');
    args.push(actorId);
  }
  const row = (
    await db.execute({
      sql: `SELECT id,purpose FROM company_write_leases WHERE ${clauses.join(' AND ')} LIMIT 1`,
      args,
    })
  ).rows[0];
  if (row)
    throw new ApiError(
      423,
      '処理中の操作があります。完了後に再実行してください',
      'company_write_in_progress',
    );
};
