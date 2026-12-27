import { clearCompanyDbCache } from '../db/company';
import {
  deleteCompanySessions,
  revokeActorSessions,
} from '../security/session';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { readRequiredDbNonEmptyString } from '../db/rowValues';
import type { DbClient, DbExecutor } from '../db/types';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import {
  readCompanyDeleteState,
  readCompanyStatus,
} from '../companyGeneration';
import { assertNoActiveCompanyWriteLeases } from '../companyWriteLease';
import {
  assertValidCompanyId,
  assertValidCompanyName,
  normalizeCompanyId,
} from '../companyInput';
import { ApiError, hasOwn } from '../http';
import {
  assertLoginNameAvailable,
  assertValidDisplayName,
  assertValidLoginName,
  createDisplayNameKey,
  createLoginKey,
  createLoginNameUpsertStatement,
  normalizeDisplayName,
  normalizeLoginName,
} from '../loginNames';
import { assertActiveSessionActor } from '../security/auth';
import type { AuthSessionSnapshot } from '../security/auth';
import { hashPin, isValidPin } from '../security/pin';
import { writeSecurityEvent } from '../security/securityEvents';
import { toUnknownRecord } from '../../utils/unknownRecord';
import {
  hasActiveHostDisplayNameConflict,
  updateActiveHostIdentity,
} from '../hostIdentity';

type HostSettingsInput = Record<string, unknown>;
type HostSettingsRow = Awaited<
  ReturnType<DbExecutor['execute']>
>['rows'][number];

type ResolvedHostSettings = {
  nextCompanyId: string;
  companyGenerationId: string;
  nextCompanyName: string;
  nextHostDisplayName: string;
  nextHostLoginId: string;
  nextHostPin: string;
  displayNameKey: string;
  loginKey: string;
  companyIdChanged: boolean;
};

type UpdateHostCompanySettingsOptions = {
  session: AuthSessionSnapshot;
  input?: unknown;
};

type HostSettingsResponseSession = {
  role: 'host';
  hostId: string;
  companyId: string;
  companyName: string;
  displayName: string;
  loginName: string;
};

const readHostSettingsTarget = async (
  db: DbExecutor,
  { companyId, hostId }: { companyId: string; hostId: string },
): Promise<HostSettingsRow> => {
  const result = await db.execute({
    sql: `SELECT h.id AS host_id, h.company_id, h.display_name, h.display_name_key, h.login_name,
                 c.generation_id, c.name AS company_name, c.status AS company_status, c.delete_state AS company_delete_state
          FROM hosts h
          INNER JOIN companies c ON c.id = h.company_id
          WHERE h.id = ? AND h.company_id = ? AND h.is_active = 1
          LIMIT 1`,
    args: [hostId, companyId],
  });
  const row = result.rows[0];
  if (!row)
    throw new ApiError(404, 'host情報が見つかりません', 'host_not_found');
  const companyStatus = readCompanyStatus(row.company_status);
  if (companyStatus !== 'active')
    throw new ApiError(
      403,
      'この会社は現在利用できません',
      'company_suspended',
    );
  const deleteState = readCompanyDeleteState(row.company_delete_state);
  if (deleteState !== null) {
    throw new ApiError(
      423,
      '会社削除処理が未完了です。完了後に再ログインしてください',
      'company_delete_in_progress',
    );
  }
  return row;
};

const assertCompanyIdAvailable = async (
  db: DbExecutor,
  nextCompanyId: string,
  currentCompanyId: string,
): Promise<void> => {
  if (nextCompanyId === currentCompanyId) return;
  const companyResult = await db.execute({
    sql: 'SELECT id FROM companies WHERE id = ? LIMIT 1',
    args: [nextCompanyId],
  });
  if (companyResult.rows[0])
    throw new ApiError(
      409,
      'この会社IDは既に使われています',
      'company_id_exists',
    );
};

const assertHostDisplayNameAvailable = async (
  db: DbExecutor,
  {
    companyId,
    displayNameKey,
    hostId,
  }: { companyId: string; displayNameKey: string; hostId: string },
): Promise<void> => {
  const conflict = await hasActiveHostDisplayNameConflict(db, {
    companyId,
    displayNameKey,
    hostId,
  });
  if (conflict)
    throw new ApiError(
      409,
      'このhost表示名は同じ会社内ですでに使用されています',
      'host_display_name_exists',
    );
};

const mapHostIdentityConstraintConflict = (error: unknown): ApiError | null => {
  const message = String(
    error instanceof Error ? error.message : error || '',
  ).toLowerCase();
  if (!/unique|constraint/u.test(message)) return null;
  if (
    message.includes('display_name_key') ||
    message.includes('uq_hosts_active_company_display_name_key')
  )
    return new ApiError(
      409,
      'このhost表示名は同じ会社内ですでに使用されています',
      'host_display_name_exists',
    );
  if (message.includes('login_key') || message.includes('login_names'))
    return new ApiError(
      409,
      'このhostログインIDは使用できません。別のIDを入力してください。',
      'host_login_id_exists',
    );
  if (message.includes('companies.id'))
    return new ApiError(
      409,
      'この会社IDは既に使われています',
      'company_id_exists',
    );
  return null;
};

const resolveHostCompanySettingsValues = ({
  before,
  input,
  currentCompanyId,
}: {
  before: HostSettingsRow;
  input: HostSettingsInput;
  currentCompanyId: string;
}): ResolvedHostSettings => {
  const nextCompanyId = normalizeCompanyId(
    hasOwn(input, 'companyId')
      ? input.companyId
      : readRequiredDbNonEmptyString(before.company_id, 'hosts.company_id'),
  );
  const nextCompanyName = assertValidCompanyName(
    hasOwn(input, 'companyName')
      ? input.companyName
      : readRequiredDbNonEmptyString(before.company_name, 'companies.name'),
  );
  const nextHostDisplayName = normalizeDisplayName(
    hasOwn(input, 'hostDisplayName')
      ? input.hostDisplayName
      : readRequiredDbNonEmptyString(before.display_name, 'hosts.display_name'),
  );
  const nextHostLoginId = normalizeLoginName(
    hasOwn(input, 'hostLoginId')
      ? input.hostLoginId
      : readRequiredDbNonEmptyString(before.login_name, 'hosts.login_name'),
  );
  const nextHostPin = hasOwn(input, 'hostPin')
    ? String(input.hostPin || '').trim()
    : '';

  assertValidCompanyId(nextCompanyId);
  assertValidDisplayName(nextHostDisplayName, { label: 'host表示名' });
  assertValidLoginName(nextHostLoginId, {
    label: 'hostログインID',
    requiredCode: 'host_login_id_required',
    invalidLengthCode: 'invalid_host_login_id_length',
    invalidCode: 'invalid_host_login_id',
  });
  if (nextHostPin && !isValidPin(nextHostPin))
    throw new ApiError(
      400,
      'host PINは4桁で入力してください',
      'invalid_host_pin',
    );

  return {
    nextCompanyId,
    companyGenerationId: readRequiredDbNonEmptyString(
      before.generation_id,
      'companies.generation_id',
    ),
    nextCompanyName,
    nextHostDisplayName,
    nextHostLoginId,
    nextHostPin,
    displayNameKey: createDisplayNameKey(nextHostDisplayName),
    loginKey: createLoginKey(nextHostLoginId),
    companyIdChanged: nextCompanyId !== currentCompanyId,
  };
};

const writeHostSettingsSecurityEvents = async (
  tx: DbExecutor,
  {
    resolved,
    currentCompanyId,
    hostId,
    now,
  }: {
    resolved: ResolvedHostSettings;
    currentCompanyId: string;
    hostId: string;
    now: number;
  },
): Promise<void> => {
  if (resolved.nextHostPin)
    await writeSecurityEvent(tx, {
      companyId: resolved.nextCompanyId,
      companyGenerationId: resolved.companyGenerationId,
      actorType: 'host',
      actorId: hostId,
      action: 'host.pin.update',
      outcome: 'success',
      details: { hostId },
      createdAt: now,
    });
  if (resolved.companyIdChanged)
    await writeSecurityEvent(tx, {
      companyId: resolved.nextCompanyId,
      companyGenerationId: resolved.companyGenerationId,
      actorType: 'host',
      actorId: hostId,
      action: 'company.id.update',
      outcome: 'success',
      details: { from: currentCompanyId, to: resolved.nextCompanyId },
      createdAt: now,
    });
};

export const hasHostCompanySensitiveMutation = ({
  currentCompanyId,
  input = {},
}: {
  currentCompanyId?: unknown;
  input?: unknown;
} = {}): boolean => {
  const typedInput = toUnknownRecord(input);
  const normalizedCurrentCompanyId = assertValidCompanyId(currentCompanyId);
  const requestedCompanyId = assertValidCompanyId(
    hasOwn(typedInput, 'companyId')
      ? typedInput.companyId
      : normalizedCurrentCompanyId,
  );
  return (
    Boolean(String(typedInput.hostPin || '').trim()) ||
    requestedCompanyId !== normalizedCurrentCompanyId
  );
};

export const updateHostCompanySettings = async (
  db: DbClient,
  { session, input = {} }: UpdateHostCompanySettingsOptions,
): Promise<{
  ok: true;
  session: HostSettingsResponseSession;
}> => {
  await assertManagementSchemaReady(db);
  const currentCompanyId = session.company_id;
  const hostId = session.actor_id;
  const canonicalInput = toUnknownRecord(input);
  const now = Date.now();
  let resolved: ResolvedHostSettings;

  try {
    resolved = await runManagementCompanyWriteTransaction(
      db,
      currentCompanyId,
      async (tx) => {
        await assertActiveSessionActor(tx, session);
        const before = await readHostSettingsTarget(tx, {
          companyId: currentCompanyId,
          hostId,
        });
        const resolved = resolveHostCompanySettingsValues({
          before,
          input: canonicalInput,
          currentCompanyId,
        });

        await assertHostDisplayNameAvailable(tx, {
          companyId: currentCompanyId,
          displayNameKey: resolved.displayNameKey,
          hostId,
        });
        await assertLoginNameAvailable(tx, resolved.loginKey, {
          actorType: 'host',
          actorId: hostId,
          message:
            'このhostログインIDは使用できません。別のIDを入力してください。',
          code: 'host_login_id_exists',
        });

        if (resolved.nextHostPin && !resolved.companyIdChanged) {
          await assertNoActiveCompanyWriteLeases(tx, currentCompanyId, {
            actorType: 'host',
            actorId: hostId,
          });
        }

        if (resolved.companyIdChanged) {
          await assertNoActiveCompanyWriteLeases(tx, currentCompanyId);
          await assertCompanyIdAvailable(
            tx,
            resolved.nextCompanyId,
            currentCompanyId,
          );
          await deleteCompanySessions(tx, currentCompanyId);
          const renamed = await tx.execute({
            sql: `UPDATE companies
                  SET id = ?, name = ?, updated_at = ?
                  WHERE id = ? AND generation_id = ? AND status = 'active' AND delete_state IS NULL`,
            args: [
              resolved.nextCompanyId,
              resolved.nextCompanyName,
              now,
              currentCompanyId,
              resolved.companyGenerationId,
            ],
          });
          if (renamed.rowsAffected !== 1)
            throw new ApiError(
              409,
              '会社状態が変更されています。再読み込みしてからやり直してください',
              'company_id_update_conflict',
            );
        } else {
          const updated = await tx.execute({
            sql: `UPDATE companies SET name = ?, updated_at = ?
                  WHERE id = ? AND generation_id = ? AND status = 'active' AND delete_state IS NULL`,
            args: [
              resolved.nextCompanyName,
              now,
              currentCompanyId,
              resolved.companyGenerationId,
            ],
          });
          if (updated.rowsAffected !== 1)
            throw new ApiError(
              409,
              '会社状態が変更されています。再読み込みしてからやり直してください',
              'company_update_conflict',
            );
        }

        const hostPinHash = resolved.nextHostPin
          ? await hashPin(resolved.nextHostPin)
          : null;
        const hostUpdated = await updateActiveHostIdentity(tx, {
          companyId: resolved.nextCompanyId,
          hostId,
          displayName: resolved.nextHostDisplayName,
          displayNameKey: resolved.displayNameKey,
          loginName: resolved.nextHostLoginId,
          pinHash: hostPinHash,
          now,
        });
        if (!hostUpdated)
          throw new ApiError(
            409,
            'hostの状態が変更されています。再読み込みしてください',
            'host_update_conflict',
          );

        await tx.execute(
          createLoginNameUpsertStatement({
            loginKey: resolved.loginKey,
            actorType: 'host',
            actorId: hostId,
            companyId: resolved.nextCompanyId,
          }),
        );

        if (resolved.nextHostPin && !resolved.companyIdChanged)
          await revokeActorSessions(tx, {
            companyId: currentCompanyId,
            actorType: 'host',
            actorId: hostId,
            now,
          });

        await writeHostSettingsSecurityEvents(tx, {
          resolved,
          currentCompanyId,
          hostId,
          now,
        });
        return resolved;
      },
      { expectedCompanyGenerationId: session.company_generation_id },
    );
  } catch (error) {
    throw mapHostIdentityConstraintConflict(error) || error;
  }
  if (resolved.companyIdChanged) {
    clearCompanyDbCache(currentCompanyId);
    clearCompanyDbCache(resolved.nextCompanyId);
  }

  return {
    ok: true,
    session: {
      role: 'host',
      hostId,
      companyId: resolved.nextCompanyId,
      companyName: resolved.nextCompanyName,
      displayName: resolved.nextHostDisplayName,
      loginName: resolved.nextHostLoginId,
    },
  };
};
