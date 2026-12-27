import { ApiError } from '../http';
import type { DbClient, DbExecutor } from '../db/types';
import {
  deleteCompanySessions,
  revokeCompanySessions,
} from '../security/session';
import {
  readNullableDbInteger,
  readNullableDbString,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import { createId } from '../id';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { normalizeDbUrlForCompare as normalizeDbUrl } from '../db/guards';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import {
  assertValidCompanyGenerationId,
  readCompanyDeleteState,
} from '../companyGeneration';
import { toUnknownRecord } from '../../utils/unknownRecord';
import { assertNoActiveCompanyWriteLeases } from '../companyWriteLease';
import { deleteCompanyDatabaseWithCleanupRecord } from './companyDatabaseCleanup';
import { deleteEventOutboxRowsForCompanyGenerations } from '../security/eventOutbox';
import {
  deleteAdminAuditLogsForCompanyGenerations,
  deleteAdminSecurityEventsForCompanyGenerations,
  readDeletedCompanyGenerations,
} from './auditGuards';
import type { CompanyGeneration } from './auditGuards';
import {
  assertSafeCompanyDbReference,
  logCompanyDatabaseCleanupError,
} from './companyDatabaseProvisioning';
import { readCompanyAdminDetailSnapshot } from './companyReadModels';
import type { CompanyAdminDetailWithGeneration } from './companyReadModels';
import { clearCompanyRuntimeCaches } from './companyMutationSupport';

type CompanyDeleteInput = {
  confirmCompanyId: unknown;
};
type CompanyDeleteTarget = {
  before: CompanyAdminDetailWithGeneration;
  claimToken: string;
  dbName: string | null;
  dbUrl: string | null;
};
type DeleteCleanupFn = typeof deleteCompanyDatabaseWithCleanupRecord;
type DeleteCompanyOptions = {
  expectedCompanyGenerationId: string;
  adminDb?: DbExecutor | null;
  deleteCompanyDatabaseWithCleanup?: DeleteCleanupFn;
  now?: number;
  deadline?: number;
  minRemainingMs?: number;
};

const COMPANY_DELETE_CLAIM_LEASE_MS = 5 * 60 * 1000;

const assertMaintenanceBudgetAvailable = ({
  deadline = 0,
  minRemainingMs = 0,
}: {
  deadline?: number;
  minRemainingMs?: number;
} = {}): void => {
  if (deadline > 0 && Date.now() + Math.max(0, minRemainingMs) > deadline) {
    throw new ApiError(
      503,
      'maintenanceの残り時間が不足しているため、次回実行へ延期します',
      'maintenance_budget_exhausted',
    );
  }
};

const isMaintenanceBudgetExhausted = (error: unknown): boolean =>
  String(toUnknownRecord(error).code || '') === 'maintenance_budget_exhausted';

export const assertCompanyDeleteConfirmation = (
  companyId: string,
  input: CompanyDeleteInput,
): void => {
  const confirmCompanyId = String(input.confirmCompanyId || '').trim();
  if (confirmCompanyId !== companyId)
    throw new ApiError(
      400,
      '削除確認用の会社IDが一致していません',
      'company_delete_confirmation_mismatch',
    );
};

const readDeleteTargetDatabase = (
  target: Record<string, unknown>,
): { dbName: string | null; dbUrl: string | null } => {
  const dbName = readNullableDbString(
    target.db_name,
    'company_databases.db_name',
  );
  const dbUrl = readNullableDbString(target.db_url, 'company_databases.db_url');
  if ((dbName === null) !== (dbUrl === null))
    throw new Error(
      'Database row invariant violation: company database name and URL must both be present or both be null',
    );
  if (dbName !== null && !dbName.trim())
    throw new Error(
      'Database row invariant violation: company_databases.db_name must be non-empty',
    );
  if (dbUrl !== null && !dbUrl.trim())
    throw new Error(
      'Database row invariant violation: company_databases.db_url must be non-empty',
    );
  return {
    dbName,
    dbUrl: dbUrl === null ? null : normalizeDbUrl(dbUrl),
  };
};

const claimCompanyDeleteTarget = async (
  db: DbClient,
  companyId: string,
  now: number,
  expectedCompanyGenerationId: string,
): Promise<CompanyDeleteTarget> =>
  runManagementCompanyWriteTransaction(
    db,
    companyId,
    async (tx) => {
      await assertNoActiveCompanyWriteLeases(tx, companyId);
      const before = await readCompanyAdminDetailSnapshot(tx, companyId, {
        includeInternalGeneration: true,
      });
      const claimToken = createId('company_delete_claim');
      const claimExpiresAt = now + COMPANY_DELETE_CLAIM_LEASE_MS;
      const targetResult = await tx.execute({
        sql: `SELECT c.id, c.delete_state, c.delete_claim_expires_at, cd.db_name, cd.db_url
            FROM companies c
            LEFT JOIN company_databases cd ON cd.company_id = c.id
            WHERE c.id = ?
            LIMIT 1`,
        args: [companyId],
      });
      const target = targetResult.rows[0];
      if (!target)
        throw new ApiError(404, '会社が見つかりません', 'company_not_found');
      const deleteState = readCompanyDeleteState(target.delete_state);
      const deleteClaimExpiresAt = readNullableDbInteger(
        target.delete_claim_expires_at,
        'companies.delete_claim_expires_at',
      );
      if (
        deleteState === 'deleting' &&
        deleteClaimExpiresAt !== null &&
        deleteClaimExpiresAt > now
      ) {
        throw new ApiError(
          423,
          '会社削除中です。完了後に再読み込みしてください',
          'company_delete_in_progress',
        );
      }
      const updateResult = await tx.execute({
        sql: `UPDATE companies
            SET status = 'inactive',
                delete_state = 'deleting',
                delete_claim_token = ?,
                delete_claim_expires_at = ?,
                updated_at = ?
            WHERE id = ?
              AND (
                delete_state IS NULL
                OR delete_state = 'delete_failed'
                OR (delete_state = 'deleting' AND (delete_claim_expires_at IS NULL OR delete_claim_expires_at <= ?))
              )`,
        args: [claimToken, claimExpiresAt, now, companyId, now],
      });
      if (updateResult.rowsAffected !== 1) {
        throw new ApiError(
          409,
          '会社削除を開始できませんでした。再読み込みしてからやり直してください',
          'company_delete_claim_failed',
        );
      }
      await revokeCompanySessions(tx, { companyId, now });

      const database = readDeleteTargetDatabase(target);
      return {
        before,
        claimToken,
        ...database,
      };
    },
    { allowDeleteLifecycle: true, expectedCompanyGenerationId },
  );

const markCompanyDeleteFailed = async (
  db: DbExecutor,
  {
    companyId,
    claimToken,
    now = Date.now(),
  }: { companyId: string; claimToken: string; now?: number },
): Promise<void> => {
  try {
    await db.execute({
      sql: `UPDATE companies
          SET delete_state = 'delete_failed',
              delete_claim_token = NULL,
              delete_claim_expires_at = NULL,
              updated_at = ?
          WHERE id = ? AND delete_claim_token = ?`,
      args: [now, companyId, claimToken],
    });
  } catch (markError) {
    logCompanyDatabaseCleanupError({
      event: 'company_delete_failure_checkpoint_failed',
      companyId,
      operation: 'company.delete.mark_failed',
      dbName: '',
      error: markError,
    });
  }
};

const deleteCurrentCompanyRow = async (
  tx: DbExecutor,
  companyId: string,
): Promise<void> => {
  for (const sql of [
    'DELETE FROM company_databases WHERE company_id = ?',
    'DELETE FROM hosts WHERE company_id = ?',
    'DELETE FROM users WHERE company_id = ?',
    'DELETE FROM company_overtime_policies WHERE company_id = ?',
    'DELETE FROM overtime_reconciliation_jobs WHERE company_id = ?',
    'DELETE FROM login_names WHERE company_id = ?',
    'DELETE FROM company_write_leases WHERE company_id = ?',
  ]) {
    await tx.execute({ sql, args: [companyId] });
  }
  await deleteCompanySessions(tx, companyId);
  await tx.execute({
    sql: 'DELETE FROM companies WHERE id = ?',
    args: [companyId],
  });
};

const normalizeDeleteGenerations = (
  target: readonly CompanyGeneration[],
): CompanyGeneration[] =>
  target.filter((generation) => Boolean(generation.ownerGenerationId.trim()));

const generationIdsFor = (
  generations: readonly CompanyGeneration[] = [],
): string[] => [
  ...new Set(
    generations
      .map((generation) => generation.ownerGenerationId.trim())
      .filter(Boolean),
  ),
];

const deleteManagementRowsForCompanyGenerations = async (
  tx: DbExecutor,
  generations: readonly CompanyGeneration[] = [],
): Promise<void> => {
  const generationIds = generationIdsFor(generations);
  if (!generationIds.length) return;
  const placeholders = generationIds.map(() => '?').join(',');
  for (const sql of [
    `DELETE FROM security_events WHERE company_generation_id IN (${placeholders})`,
    `DELETE FROM internal_api_logs WHERE company_generation_id IN (${placeholders})`,
    `DELETE FROM company_database_cleanups WHERE company_generation_id IN (${placeholders})`,
  ]) {
    await tx.execute({ sql, args: generationIds });
  }
  await tx.execute({
    sql: `DELETE FROM company_generation_history
          WHERE generation_id IN (${placeholders})
             OR replacement_generation_id IN (${placeholders})`,
    args: [...generationIds, ...generationIds],
  });
  await deleteEventOutboxRowsForCompanyGenerations(tx, generations);
};

const retryCompanyDatabaseCleanupBacklogStrict = async (
  db: DbExecutor,
  targetGenerations: readonly CompanyGeneration[],
  {
    deleteCompanyDatabaseWithCleanup = deleteCompanyDatabaseWithCleanupRecord,
    deadline = 0,
    minRemainingMs = 0,
  }: {
    deleteCompanyDatabaseWithCleanup?: DeleteCleanupFn;
    deadline?: number;
    minRemainingMs?: number;
  } = {},
): Promise<void> => {
  const generationIds = generationIdsFor(
    normalizeDeleteGenerations(targetGenerations),
  );
  if (!generationIds.length) return;
  const placeholders = generationIds.map(() => '?').join(',');
  const rows = (
    await db.execute({
      sql: `SELECT id, company_id, company_generation_id, operation, db_name, status
            FROM company_database_cleanups
            WHERE company_generation_id IN (${placeholders})
              AND status != 'completed'
            ORDER BY updated_at ASC, created_at ASC`,
      args: generationIds,
    })
  ).rows;
  for (const row of rows) {
    assertMaintenanceBudgetAvailable({ deadline, minRemainingMs });
    const result = await deleteCompanyDatabaseWithCleanup(db, {
      companyId: readRequiredDbNonEmptyString(
        row.company_id,
        'company_database_cleanups.company_id',
      ),
      companyGenerationId: assertValidCompanyGenerationId(
        readRequiredDbNonEmptyString(
          row.company_generation_id,
          'company_database_cleanups.company_generation_id',
        ),
      ),
      operation: readRequiredDbNonEmptyString(
        row.operation,
        'company_database_cleanups.operation',
      ),
      dbName: readRequiredDbNonEmptyString(
        row.db_name,
        'company_database_cleanups.db_name',
      ),
      expectedCleanupId: readRequiredDbNonEmptyString(
        row.id,
        'company_database_cleanups.id',
      ),
      ensureRecord: false,
      throwOnFailure: true,
    });
    if (result.pending) {
      throw new ApiError(
        423,
        '会社DB物理削除の未完了処理があります。時間をおいて削除を再実行してください',
        'company_database_cleanup_pending',
      );
    }
  }
};

export const deleteCompanyFromAdmin = async (
  db: DbClient,
  companyId: string,
  input: CompanyDeleteInput,
  {
    expectedCompanyGenerationId: rawExpectedCompanyGenerationId,
    adminDb = null,
    deleteCompanyDatabaseWithCleanup = deleteCompanyDatabaseWithCleanupRecord,
    now = Date.now(),
    deadline = 0,
    minRemainingMs = 0,
  }: DeleteCompanyOptions,
) => {
  await assertManagementSchemaReady(db);
  const expectedCompanyGenerationId = assertValidCompanyGenerationId(
    rawExpectedCompanyGenerationId,
  );
  assertCompanyDeleteConfirmation(companyId, input);
  let deletedCompanyDatabase: Awaited<ReturnType<DeleteCleanupFn>> | null =
    null;

  assertMaintenanceBudgetAvailable({ deadline, minRemainingMs });
  const deleteTarget = await claimCompanyDeleteTarget(
    db,
    companyId,
    now,
    expectedCompanyGenerationId,
  );
  const before = deleteTarget.before;

  const deletedCompanyGenerations = await readDeletedCompanyGenerations(db, {
    ownerGenerationId: before.generationId,
  });

  await retryCompanyDatabaseCleanupBacklogStrict(
    db,
    deletedCompanyGenerations,
    {
      deleteCompanyDatabaseWithCleanup,
      deadline,
      minRemainingMs,
    },
  );

  if (deleteTarget.dbName !== null) {
    try {
      if (deleteTarget.dbUrl === null)
        throw new Error(
          'Database row invariant violation: company database URL is required when database name exists',
        );
      if (!deleteTarget.dbUrl.startsWith('libsql://'))
        throw new ApiError(
          400,
          'この会社DBはTurso DBではないため、adminから物理削除できません',
          'company_database_delete_unsupported',
        );
      const safeReference = assertSafeCompanyDbReference({
        dbName: deleteTarget.dbName,
        dbUrl: deleteTarget.dbUrl,
      });
      assertMaintenanceBudgetAvailable({ deadline, minRemainingMs });
      deletedCompanyDatabase = await deleteCompanyDatabaseWithCleanup(db, {
        companyId,
        companyGenerationId: before.generationId,
        operation: 'company.delete',
        dbName: safeReference.dbName,
        throwOnFailure: true,
      });
      if (deletedCompanyDatabase.pending) {
        throw new ApiError(
          423,
          '会社DB物理削除の未完了処理があります。時間をおいて削除を再実行してください',
          'company_database_cleanup_pending',
        );
      }
    } catch (error) {
      if (!isMaintenanceBudgetExhausted(error)) {
        await markCompanyDeleteFailed(db, {
          companyId,
          claimToken: deleteTarget.claimToken,
        });
      }
      throw error;
    }
  }
  try {
    if (adminDb) {
      await deleteAdminAuditLogsForCompanyGenerations(
        adminDb,
        deletedCompanyGenerations,
      );
      await deleteAdminSecurityEventsForCompanyGenerations(
        adminDb,
        deletedCompanyGenerations,
      );
    }
    await runManagementCompanyWriteTransaction(
      db,
      companyId,
      async (tx) => {
        const claimResult = await tx.execute({
          sql: 'SELECT delete_claim_token FROM companies WHERE id = ? LIMIT 1',
          args: [companyId],
        });
        const claimRow = claimResult.rows[0];
        if (!claimRow) return;
        const currentClaimToken = readNullableDbString(
          claimRow.delete_claim_token,
          'companies.delete_claim_token',
        );
        if (currentClaimToken !== deleteTarget.claimToken) {
          throw new ApiError(
            409,
            '会社削除の処理権限が更新されています。再読み込みしてからやり直してください',
            'company_delete_claim_lost',
          );
        }
        await deleteManagementRowsForCompanyGenerations(
          tx,
          deletedCompanyGenerations,
        );
        await deleteCurrentCompanyRow(tx, companyId);
      },
      {
        allowDeleteLifecycle: true,
        expectedCompanyGenerationId: before.generationId,
      },
    );
  } catch (error) {
    await markCompanyDeleteFailed(db, {
      companyId,
      claimToken: deleteTarget.claimToken,
    });
    throw error;
  }

  clearCompanyRuntimeCaches(companyId);
  return { deletedCompanyDatabase };
};
