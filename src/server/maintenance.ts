import { getAdminDb } from './db/admin';
import { getManagementDb } from './db/management';
import {
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import type { DbExecutor } from './db/types';
import {
  CLEANUP_PROVIDER_TIMEOUT_BUDGET_MS,
  retryPendingCompanyDatabaseCleanups,
} from './admin/companyDatabaseCleanup';
import { retryPendingOvertimeReconciliations } from './overtimePolicies';
import {
  DB_TOKEN_ROTATE_AHEAD_MS,
  TURSO_PLATFORM_TIMEOUT_MS,
  rotateCompanyDatabaseAuthToken,
} from './turso/platform';
import { retryEventDeliveryOutbox } from './security/eventOutbox';
import { recoverStaleInternalApiLogs } from './internal/requestLog';
import { recoverInternalCompanyOperation } from './internal/companyProvisioning';
import { recoverStaleCompanyDeletesGenerationBound as recoverStaleCompanyDeletes } from './admin/staleCompanyDeleteRecovery';
import { cleanupCompanyExportLogsForMaintenance } from './companyExportLogCleanup';
import { deleteExpiredCompanyWriteLeases } from './companyWriteLease';
import type { MaintenanceRunStatus } from '../utils/runtimeContracts';

const INTERNAL_LOG_PROCESSING_STALE_MS = 15 * 60 * 1000;
const DEFAULT_COMPANY_DB_CLEANUP_LIMIT = 5;
const DEFAULT_OVERTIME_RECONCILIATION_LIMIT = 5;
const DEFAULT_MAINTENANCE_BUDGET_MS = 25_000;
const MAINTENANCE_SAFETY_BUFFER_MS = 1_000;
const SECURITY_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
const TOKEN_ROTATION_CANDIDATE_LIMIT = 25;
const TOKEN_ROTATION_CONCURRENCY = 5;
const TOKEN_ROTATION_MIN_REMAINING_MS = TURSO_PLATFORM_TIMEOUT_MS + 1_500;

const readAggregateInteger = (
  row: Record<string, unknown> | undefined,
  field: string,
): number => {
  if (!row)
    throw new Error(
      `Database row invariant violation: ${field} row is required`,
    );
  return readRequiredDbInteger(row[field], field);
};

const countRows = async (
  db: DbExecutor,
  sql: string,
  args: Array<string | number | bigint | boolean | null> = [],
): Promise<number> => {
  const result = await db.execute({ sql, args });
  return readAggregateInteger(result.rows[0], 'count');
};

const deleteRows = async (
  db: DbExecutor,
  sql: string,
  args: Array<string | number | bigint | boolean | null> = [],
): Promise<number> => {
  const result = await db.execute({ sql, args });
  return result.rowsAffected;
};

const getErrorMessage = (error: unknown): string =>
  String(error instanceof Error ? error.message : error || '');

export const runMaintenance = async ({
  now = Date.now(),
  companyCleanupLimit = DEFAULT_COMPANY_DB_CLEANUP_LIMIT,
  overtimeReconciliationLimit = DEFAULT_OVERTIME_RECONCILIATION_LIMIT,
  budgetMs = DEFAULT_MAINTENANCE_BUDGET_MS,
}: {
  now?: number;
  companyCleanupLimit?: number;
  overtimeReconciliationLimit?: number;
  budgetMs?: number;
} = {}) => {
  const startedAt = Date.now();
  const deadline =
    startedAt + Math.max(1_000, budgetMs) - MAINTENANCE_SAFETY_BUFFER_MS;
  const managementDb = getManagementDb();
  const adminDb = getAdminDb();
  const staleInternalLogBefore = now - INTERNAL_LOG_PROCESSING_STALE_MS;

  const counts = {
    expiredSessions: await countRows(
      managementDb,
      'SELECT COUNT(*) AS count FROM sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL',
      [now],
    ),
    expiredAdminSessions: await countRows(
      adminDb,
      'SELECT COUNT(*) AS count FROM admin_sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL',
      [now],
    ),
    expiredLoginRateLimits: await countRows(
      managementDb,
      'SELECT COUNT(*) AS count FROM login_rate_limits WHERE expires_at <= ?',
      [now],
    ),
    expiredAdminLoginRateLimits: await countRows(
      adminDb,
      'SELECT COUNT(*) AS count FROM admin_login_rate_limits WHERE expires_at <= ?',
      [now],
    ),
    staleInternalApiLogs: await countRows(
      managementDb,
      "SELECT COUNT(*) AS count FROM internal_api_logs WHERE status = 'processing' AND updated_at <= ?",
      [staleInternalLogBefore],
    ),
    staleCompanyDeletes: await countRows(
      managementDb,
      "SELECT COUNT(*) AS count FROM companies WHERE delete_state = 'deleting' AND delete_claim_expires_at <= ?",
      [now],
    ),
  };

  const deleted: Record<string, number> = {
    sessions: await deleteRows(
      managementDb,
      'DELETE FROM sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL',
      [now],
    ),
    adminSessions: await deleteRows(
      adminDb,
      'DELETE FROM admin_sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL',
      [now],
    ),
    loginRateLimits: await deleteRows(
      managementDb,
      'DELETE FROM login_rate_limits WHERE expires_at <= ?',
      [now],
    ),
    adminLoginRateLimits: await deleteRows(
      adminDb,
      'DELETE FROM admin_login_rate_limits WHERE expires_at <= ?',
      [now],
    ),
  };

  await deleteRows(
    managementDb,
    'DELETE FROM passkey_registration_grants WHERE expires_at <= ?',
    [now],
  );
  await deleteRows(
    managementDb,
    'DELETE FROM passkey_consumed_challenges WHERE expires_at <= ?',
    [now],
  );

  const retentionBefore = now - SECURITY_RETENTION_MS;
  deleted.securityEvents = await deleteRows(
    managementDb,
    'DELETE FROM security_events WHERE created_at < ?',
    [retentionBefore],
  );
  deleted.adminSecurityEvents = await deleteRows(
    adminDb,
    'DELETE FROM security_events WHERE created_at < ?',
    [retentionBefore],
  );
  deleted.adminAuditLogs = await deleteRows(
    adminDb,
    'DELETE FROM admin_audit_logs WHERE created_at < ?',
    [retentionBefore],
  );
  deleted.internalApiLogs = await deleteRows(
    managementDb,
    "DELETE FROM internal_api_logs WHERE created_at < ? AND status IN ('succeeded','failed')",
    [retentionBefore],
  );
  deleted.completedOvertimeJobs = await deleteRows(
    managementDb,
    "DELETE FROM overtime_reconciliation_jobs WHERE completed_at IS NOT NULL AND completed_at < ? AND status='completed'",
    [retentionBefore],
  );
  deleted.completedDbCleanups = await deleteRows(
    managementDb,
    "DELETE FROM company_database_cleanups WHERE completed_at IS NOT NULL AND completed_at < ? AND status='completed'",
    [retentionBefore],
  );
  deleted.writeLeases = await deleteExpiredCompanyWriteLeases(
    managementDb,
    now,
  );
  const companyExportLogCleanup = await cleanupCompanyExportLogsForMaintenance(
    managementDb,
    { retentionBefore, now, deadline },
  );

  const tokenRows = (
    await managementDb.execute({
      sql: `SELECT company_id, db_name, token_expires_at
          FROM company_databases
          WHERE db_url LIKE 'libsql://%'
            AND token_expires_at IS NOT NULL
            AND token_expires_at <= ?
          ORDER BY COALESCE(token_rotation_last_attempt_at, 0) ASC,
                   token_expires_at ASC
          LIMIT ?`,
      args: [now + DB_TOKEN_ROTATE_AHEAD_MS, TOKEN_ROTATION_CANDIDATE_LIMIT],
    })
  ).rows;
  const tokenRotations = [];
  let tokenRotationAttempted = 0;
  let tokenRotationSkippedByBudget = 0;
  let tokenIndex = 0;
  while (tokenIndex < tokenRows.length) {
    if (Date.now() + TOKEN_ROTATION_MIN_REMAINING_MS > deadline) {
      tokenRotationSkippedByBudget += tokenRows.length - tokenIndex;
      break;
    }
    const batch = tokenRows.slice(
      tokenIndex,
      tokenIndex + TOKEN_ROTATION_CONCURRENCY,
    );
    tokenIndex += batch.length;
    tokenRotationAttempted += batch.length;
    const batchResults = await Promise.all(
      batch.map(async (row) => {
        const companyId = readRequiredDbNonEmptyString(
          row.company_id,
          'company_databases.company_id',
        );
        const dbName = readRequiredDbNonEmptyString(
          row.db_name,
          'company_databases.db_name',
        );
        const tokenExpiresAt = readRequiredDbInteger(
          row.token_expires_at,
          'company_databases.token_expires_at',
        );
        const attemptStartedAt = Date.now();
        try {
          const rotated = await rotateCompanyDatabaseAuthToken(dbName);
          return {
            companyId,
            ok: true,
            tokenExpiresAt: rotated.tokenExpiresAt,
          };
        } catch (error) {
          const message = getErrorMessage(error).slice(0, 300);
          try {
            await managementDb.execute({
              sql: `UPDATE company_databases
                  SET token_rotation_last_attempt_at = ?, updated_at = ?
                  WHERE company_id = ? AND db_name = ? AND token_expires_at = ?`,
              args: [
                attemptStartedAt,
                Date.now(),
                companyId,
                dbName,
                tokenExpiresAt,
              ],
            });
          } catch (checkpointError) {
            console.error(
              JSON.stringify({
                event: 'token_rotation_attempt_checkpoint_failed',
                companyId,
                dbName,
                error: getErrorMessage(checkpointError).slice(0, 300),
              }),
            );
          }
          return { companyId, ok: false, error: message };
        }
      }),
    );
    tokenRotations.push(...batchResults);
  }
  const tokenBacklog = (
    await managementDb.execute({
      sql: `SELECT
            COALESCE(SUM(CASE WHEN token_expires_at <= ? THEN 1 ELSE 0 END), 0) AS expired_count,
            COALESCE(SUM(CASE WHEN token_expires_at <= ? THEN 1 ELSE 0 END), 0) AS rotate_ahead_count
          FROM company_databases
          WHERE db_url LIKE 'libsql://%' AND token_expires_at IS NOT NULL`,
      args: [now, now + DB_TOKEN_ROTATE_AHEAD_MS],
    })
  ).rows[0];
  const tokenRotationSummary = {
    selected: tokenRows.length,
    attempted: tokenRotationAttempted,
    succeeded: tokenRotations.filter((item) => item.ok).length,
    failed: tokenRotations.filter((item) => !item.ok).length,
    skippedByBudget: tokenRotationSkippedByBudget,
    expired: readAggregateInteger(tokenBacklog, 'expired_count'),
    pendingWithinRotateWindow: readAggregateInteger(
      tokenBacklog,
      'rotate_ahead_count',
    ),
  };

  const staleInternalApiLogs = await recoverStaleInternalApiLogs(managementDb, {
    staleBefore: staleInternalLogBefore,
    now,
    deadline,
    recover: ({ action, companyId, companyGenerationId, body }) =>
      recoverInternalCompanyOperation(managementDb, {
        action,
        companyId,
        companyGenerationId,
        body,
      }),
  });
  const staleCompanyDeletes = await recoverStaleCompanyDeletes(managementDb, {
    adminDb,
    now,
    limit: companyCleanupLimit,
    deadline,
    minRemainingMs: CLEANUP_PROVIDER_TIMEOUT_BUDGET_MS,
  });

  const overtimeReconciliations = await retryPendingOvertimeReconciliations(
    managementDb,
    {
      limit: overtimeReconciliationLimit,
      deadline,
    },
  );
  const companyDatabaseCleanups = await retryPendingCompanyDatabaseCleanups(
    managementDb,
    {
      limit: companyCleanupLimit,
      deadline,
      minRemainingMs: CLEANUP_PROVIDER_TIMEOUT_BUDGET_MS,
    },
  );
  const eventDeliveries = await retryEventDeliveryOutbox(
    managementDb,
    adminDb,
    {
      deadline,
    },
  );

  const failures = [];
  const exportFailures = companyExportLogCleanup.results.filter(
    (item) => !item.ok,
  );
  if (exportFailures.length)
    failures.push({
      area: 'company_export_log_cleanup',
      count: exportFailures.length,
    });
  if (tokenRotationSummary.failed)
    failures.push({
      area: 'company_db_token_rotation',
      count: tokenRotationSummary.failed,
    });
  if (tokenRotationSummary.expired)
    failures.push({
      area: 'company_db_token_expired',
      count: tokenRotationSummary.expired,
    });
  if (overtimeReconciliations.failed)
    failures.push({
      area: 'overtime_reconciliation',
      count: overtimeReconciliations.failed,
    });
  if (companyDatabaseCleanups.failed)
    failures.push({
      area: 'company_database_cleanup',
      count: companyDatabaseCleanups.failed,
    });
  if (eventDeliveries.failed)
    failures.push({
      area: 'event_delivery_outbox',
      count: eventDeliveries.failed,
    });
  if (staleCompanyDeletes.failed)
    failures.push({
      area: 'stale_company_delete_recovery',
      count: staleCompanyDeletes.failed,
    });

  const warnings = [];
  if (staleInternalApiLogs.unknown)
    warnings.push({
      area: 'internal_api_unknown',
      count: staleInternalApiLogs.unknown,
    });
  if (counts.staleInternalApiLogs > staleInternalApiLogs.selected)
    warnings.push({
      area: 'internal_api_stale_recovery_backlog',
      count: counts.staleInternalApiLogs - staleInternalApiLogs.selected,
    });
  if (counts.staleCompanyDeletes > staleCompanyDeletes.selected)
    warnings.push({
      area: 'stale_company_delete_recovery_backlog',
      count: counts.staleCompanyDeletes - staleCompanyDeletes.selected,
    });
  if (companyExportLogCleanup.skippedByBudget)
    warnings.push({
      area: 'company_export_log_cleanup_budget',
      count: companyExportLogCleanup.skippedByBudget,
    });
  if (staleInternalApiLogs.skippedByBudget)
    warnings.push({
      area: 'internal_api_stale_recovery_budget',
      count: staleInternalApiLogs.skippedByBudget,
    });
  if (staleCompanyDeletes.skippedByBudget)
    warnings.push({
      area: 'stale_company_delete_recovery_budget',
      count: staleCompanyDeletes.skippedByBudget,
    });
  if (tokenRotationSummary.skippedByBudget)
    warnings.push({
      area: 'company_db_token_rotation_budget',
      count: tokenRotationSummary.skippedByBudget,
    });
  if (overtimeReconciliations.skippedByBudget)
    warnings.push({
      area: 'overtime_reconciliation_budget',
      count: overtimeReconciliations.skippedByBudget,
    });
  if (companyDatabaseCleanups.skippedByBudget)
    warnings.push({
      area: 'company_database_cleanup_budget',
      count: companyDatabaseCleanups.skippedByBudget,
    });
  if (eventDeliveries.skippedByBudget)
    warnings.push({
      area: 'event_delivery_budget',
      count: eventDeliveries.skippedByBudget,
    });
  if (tokenRotationSummary.pendingWithinRotateWindow)
    warnings.push({
      area: 'company_db_token_rotation_pending',
      count: tokenRotationSummary.pendingWithinRotateWindow,
    });
  if (overtimeReconciliations.pending)
    warnings.push({
      area: 'overtime_reconciliation_pending',
      count: overtimeReconciliations.pending,
    });
  if (companyDatabaseCleanups.pending)
    warnings.push({
      area: 'company_database_cleanup_pending',
      count: companyDatabaseCleanups.pending,
    });
  if (eventDeliveries.pending)
    warnings.push({
      area: 'event_delivery_pending',
      count: eventDeliveries.pending,
    });
  const staleDeletePending =
    staleCompanyDeletes.selected -
    staleCompanyDeletes.recovered -
    staleCompanyDeletes.superseded -
    staleCompanyDeletes.failed;
  if (staleDeletePending > 0) {
    warnings.push({
      area: 'stale_company_delete_recovery_pending',
      count: staleDeletePending,
    });
  }

  const finishedAt = Date.now();
  const complete = failures.length === 0 && warnings.length === 0;
  const status: MaintenanceRunStatus = failures.length
    ? 'partial_failure'
    : warnings.length
      ? 'incomplete'
      : 'success';
  const ok = complete;
  const runState = JSON.stringify({
    startedAt,
    finishedAt,
    ok,
    complete,
    status,
    failures,
    warnings,
  });
  await managementDb.execute({
    sql: `INSERT INTO maintenance_state(key,value,updated_at) VALUES('last_run',?,?)
          ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,
    args: [runState, finishedAt],
  });
  if (ok) {
    const successState = JSON.stringify({ startedAt, finishedAt });
    await managementDb.execute({
      sql: `INSERT INTO maintenance_state(key,value,updated_at) VALUES('last_full_success',?,?)
            ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,
      args: [successState, finishedAt],
    });
  }

  return {
    ok,
    complete,
    status,
    startedAt,
    finishedAt,
    partial: !complete,
    failures,
    warnings,
    counts,
    deleted,
    staleInternalApiLogs,
    staleCompanyDeletes,
    staleInternalApiLogsMarkedUnknown: staleInternalApiLogs.unknown,
    staleInternalApiLogsRecovered: staleInternalApiLogs.recovered,
    overtimeReconciliations,
    companyDatabaseCleanups,
    eventDeliveries,
    tokenRotations,
    tokenRotationSummary,
    companyExportLogCleanup,
    maintenanceBudgetMs: budgetMs,
  };
};
