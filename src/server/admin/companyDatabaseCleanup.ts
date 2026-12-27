import { createId } from '../id';
import { deleteTursoDatabase } from '../turso/platform';
import {
  readNullableDbString,
  readRequiredDbEnum,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import type { DbExecutor } from '../db/types';
import { COMPANY_DATABASE_CLEANUP_STATUSES } from '../../utils/runtimeContracts';

export { COMPANY_DATABASE_CLEANUP_STATUSES };

const ERROR_MESSAGE_MAX_LENGTH = 500;
const PROVISIONING_CLAIM_LEASE_MS = 15 * 60 * 1000;
const CLEANUP_CLAIM_LEASE_MS = 5 * 60 * 1000;
const PROVISIONING_CLAIM_PREFIX = 'db_cleanup_provisioning:';
const PROTECTED_ROLLBACK_OPERATIONS = new Set([
  'company.create.rollback',
  'company.replace.rollback',
]);
export const CLEANUP_PROVIDER_TIMEOUT_BUDGET_MS = 16_000;

export const createDeleteCompanyDatabaseCleanupStatement = ({
  operation,
  dbName,
}: {
  operation: string;
  dbName: string;
}) => ({
  sql: 'DELETE FROM company_database_cleanups WHERE operation = ? AND db_name = ?',
  args: [operation, dbName],
});

type DeleteDatabase = typeof deleteTursoDatabase;
type CleanupClaimResult =
  | { state: 'claimed'; claimToken: string }
  | { state: 'completed' }
  | { state: 'deferred' };
export type CompanyDatabaseCleanupResult = {
  dbName: string;
  claimed: boolean;
  pending: boolean;
  notFound: boolean;
};
type CleanupRecordOptions = {
  companyId: string;
  companyGenerationId?: string;
  operation: string;
  dbName: string;
  now?: number;
};
type CleanupDeleteCommonOptions = {
  companyGenerationId?: string;
  operation: string;
  dbName: string;
  expectedCleanupId?: string;
  throwOnFailure?: boolean;
  deleteDatabase?: DeleteDatabase;
};
type CleanupDeleteOptions =
  | (CleanupDeleteCommonOptions & { companyId: string; ensureRecord?: true })
  | (CleanupDeleteCommonOptions & { companyId?: string; ensureRecord: false });
type CleanupRetryResult = {
  selected: number;
  attempted: number;
  completed: number;
  failed: number;
  deferred: number;
  pending: number;
  skippedByBudget: number;
  results: Array<{
    companyId: string | null;
    operation: string;
    dbName: string;
    ok: boolean;
    claimed: boolean;
    pending: boolean;
    notFound: boolean;
  }>;
};

const serializeError = (error: unknown): { name: string; message: string } => ({
  name: error instanceof Error ? error.name : 'Error',
  message: String(error instanceof Error ? error.message : error).slice(
    0,
    ERROR_MESSAGE_MAX_LENGTH,
  ),
});

const logServerError = (
  event: string,
  details: Record<string, unknown> = {},
): void => {
  console.error(JSON.stringify({ event, ...details }));
};

const isProtectedRollbackOperation = (operation: string): boolean =>
  PROTECTED_ROLLBACK_OPERATIONS.has(operation);

export const ensureCompanyDatabaseCleanupRecord = async (
  db: DbExecutor,
  {
    companyId,
    companyGenerationId = '',
    operation,
    dbName,
    now = Date.now(),
  }: CleanupRecordOptions,
): Promise<void> => {
  if (!companyId.trim())
    throw new Error(
      'Company database cleanup record invariant violation: companyId is required',
    );
  const cleanupId = createId('db_cleanup');
  const protectedRollback = isProtectedRollbackOperation(operation);
  const claimToken = protectedRollback
    ? `${PROVISIONING_CLAIM_PREFIX}${cleanupId}`
    : null;
  const claimExpiresAt = protectedRollback
    ? now + PROVISIONING_CLAIM_LEASE_MS
    : null;
  await db.execute({
    sql: `INSERT INTO company_database_cleanups
          (id, company_id, company_generation_id, operation, db_name, status, claim_token, claim_expires_at, attempt_count, last_error, created_at, updated_at, completed_at)
          VALUES (?, ?, COALESCE(?, (SELECT generation_id FROM companies WHERE id = ? LIMIT 1)), ?, ?, ?, ?, ?, 0, NULL, ?, ?, NULL)
          ON CONFLICT(operation, db_name) DO NOTHING`,
    args: [
      cleanupId,
      companyId,
      companyGenerationId || null,
      companyId,
      operation,
      dbName,
      protectedRollback ? 'processing' : 'pending',
      claimToken,
      claimExpiresAt,
      now,
      now,
    ],
  });
};

const claimCleanupRecord = async (
  db: DbExecutor,
  {
    operation,
    dbName,
    expectedCleanupId = '',
    allowProtectedProvisioning = false,
    now,
  }: {
    operation: string;
    dbName: string;
    expectedCleanupId?: string;
    allowProtectedProvisioning?: boolean;
    now: number;
  },
): Promise<CleanupClaimResult> => {
  const claimToken = createId('db_cleanup_claim');
  const claimExpiresAt = now + CLEANUP_CLAIM_LEASE_MS;
  const cleanupId = expectedCleanupId.trim();
  const result = await db.execute({
    sql: `UPDATE company_database_cleanups
          SET status = 'processing',
              claim_token = ?,
              claim_expires_at = ?,
              last_error = NULL,
              updated_at = ?
          WHERE operation = ? AND db_name = ?
            ${cleanupId ? 'AND id = ?' : ''}
            AND (
              status IN ('pending', 'failed')
              OR (status = 'processing' AND claim_expires_at <= ?)
              OR (? = 1 AND status = 'processing' AND claim_token LIKE ?)
            )`,
    args: [
      claimToken,
      claimExpiresAt,
      now,
      operation,
      dbName,
      ...(cleanupId ? [cleanupId] : []),
      now,
      allowProtectedProvisioning ? 1 : 0,
      `${PROVISIONING_CLAIM_PREFIX}%`,
    ],
  });
  if (result.rowsAffected === 1) return { state: 'claimed', claimToken };

  const statusResult = await db.execute({
    sql: `SELECT status
          FROM company_database_cleanups
          WHERE operation = ? AND db_name = ?
            ${cleanupId ? 'AND id = ?' : ''}
          LIMIT 1`,
    args: [operation, dbName, ...(cleanupId ? [cleanupId] : [])],
  });
  const statusRow = statusResult.rows[0];
  if (!statusRow) return { state: 'deferred' };
  const status = readRequiredDbEnum(
    statusRow.status,
    'company_database_cleanups.status',
    COMPANY_DATABASE_CLEANUP_STATUSES,
  );
  return status === 'completed'
    ? { state: 'completed' }
    : { state: 'deferred' };
};

const markCleanupCompleted = async (
  db: DbExecutor,
  {
    operation,
    dbName,
    claimToken,
    now = Date.now(),
  }: { operation: string; dbName: string; claimToken: string; now?: number },
): Promise<void> => {
  const result = await db.execute({
    sql: `UPDATE company_database_cleanups
          SET status = 'completed',
              claim_token = NULL,
              claim_expires_at = NULL,
              attempt_count = attempt_count + 1,
              last_error = NULL,
              updated_at = ?,
              completed_at = ?
          WHERE operation = ? AND db_name = ? AND claim_token = ?`,
    args: [now, now, operation, dbName, claimToken],
  });
  if (result.rowsAffected !== 1)
    throw new Error('company_database_cleanup_completed_update_missed');
};

const markCleanupFailed = async (
  db: DbExecutor,
  {
    operation,
    dbName,
    claimToken,
    error,
    now = Date.now(),
  }: {
    operation: string;
    dbName: string;
    claimToken: string;
    error: unknown;
    now?: number;
  },
): Promise<void> => {
  const result = await db.execute({
    sql: `UPDATE company_database_cleanups
          SET status = 'failed',
              claim_token = NULL,
              claim_expires_at = NULL,
              attempt_count = attempt_count + 1,
              last_error = ?,
              updated_at = ?
          WHERE operation = ? AND db_name = ? AND claim_token = ?`,
    args: [serializeError(error).message, now, operation, dbName, claimToken],
  });
  if (result.rowsAffected !== 1)
    throw new Error('company_database_cleanup_failed_update_missed');
};

export const deleteCompanyDatabaseWithCleanupRecord = async (
  db: DbExecutor,
  {
    companyId = '',
    companyGenerationId = '',
    operation,
    dbName,
    expectedCleanupId = '',
    ensureRecord = true,
    throwOnFailure = false,
    deleteDatabase = deleteTursoDatabase,
  }: CleanupDeleteOptions,
): Promise<CompanyDatabaseCleanupResult> => {
  if (!operation.trim() || !dbName.trim())
    throw new Error(
      'Company database cleanup invariant violation: operation and dbName are required',
    );
  if (ensureRecord && !companyId.trim())
    throw new Error(
      'Company database cleanup record invariant violation: companyId is required',
    );
  const now = Date.now();
  let claim: CleanupClaimResult;

  try {
    if (ensureRecord) {
      await ensureCompanyDatabaseCleanupRecord(db, {
        companyId,
        companyGenerationId,
        operation,
        dbName,
        now,
      });
    }
    claim = await claimCleanupRecord(db, {
      operation,
      dbName,
      expectedCleanupId,
      allowProtectedProvisioning:
        ensureRecord && isProtectedRollbackOperation(operation),
      now,
    });
  } catch (error) {
    logServerError('company_database_cleanup_claim_failed', {
      companyId,
      operation,
      dbName,
      error: serializeError(error),
    });
    if (throwOnFailure) throw error;
    return { dbName, claimed: false, pending: true, notFound: false };
  }

  if (claim.state === 'completed')
    return { dbName, claimed: false, pending: false, notFound: false };
  if (claim.state === 'deferred')
    return { dbName, claimed: false, pending: true, notFound: false };

  try {
    const result = await deleteDatabase(dbName);
    await markCleanupCompleted(db, {
      operation,
      dbName,
      claimToken: claim.claimToken,
    });
    return {
      dbName,
      claimed: true,
      pending: false,
      notFound: result.notFound,
    };
  } catch (error) {
    try {
      await markCleanupFailed(db, {
        operation,
        dbName,
        claimToken: claim.claimToken,
        error,
      });
    } catch (recordError) {
      logServerError('company_database_cleanup_failed_record_update_failed', {
        companyId,
        operation,
        dbName,
        error: serializeError(recordError),
      });
    }
    logServerError('company_database_cleanup_failed', {
      companyId,
      operation,
      dbName,
      error: serializeError(error),
    });
    if (throwOnFailure) throw error;
    return { dbName, claimed: true, pending: true, notFound: false };
  }
};

export const retryPendingCompanyDatabaseCleanups = async (
  db: DbExecutor,
  {
    limit = 3,
    deadline = 0,
    minRemainingMs = CLEANUP_PROVIDER_TIMEOUT_BUDGET_MS,
    deleteDatabase = deleteTursoDatabase,
  }: {
    limit?: number;
    deadline?: number;
    minRemainingMs?: number;
    deleteDatabase?: DeleteDatabase;
  } = {},
): Promise<CleanupRetryResult> => {
  const now = Date.now();
  const result = await db.execute({
    sql: `SELECT id, company_id, company_generation_id, operation, db_name
          FROM company_database_cleanups
          WHERE status IN ('pending', 'failed')
             OR (status = 'processing' AND claim_expires_at <= ?)
          ORDER BY updated_at ASC
          LIMIT ?`,
    args: [now, limit],
  });

  let attempted = 0;
  let completed = 0;
  let failed = 0;
  let deferred = 0;
  let skippedByBudget = 0;
  const results: CleanupRetryResult['results'] = [];
  for (const row of result.rows) {
    if (deadline && Date.now() + minRemainingMs > deadline) {
      skippedByBudget = result.rows.length - attempted;
      break;
    }
    attempted += 1;
    const companyId = readNullableDbString(
      row.company_id,
      'company_database_cleanups.company_id',
    );
    const companyGenerationId = readNullableDbString(
      row.company_generation_id,
      'company_database_cleanups.company_generation_id',
    );
    const operation = readRequiredDbNonEmptyString(
      row.operation,
      'company_database_cleanups.operation',
    );
    const dbName = readRequiredDbNonEmptyString(
      row.db_name,
      'company_database_cleanups.db_name',
    );
    const cleanupId = readRequiredDbNonEmptyString(
      row.id,
      'company_database_cleanups.id',
    );
    const cleanup = await deleteCompanyDatabaseWithCleanupRecord(db, {
      ...(companyId ? { companyId } : {}),
      ...(companyGenerationId ? { companyGenerationId } : {}),
      operation,
      dbName,
      expectedCleanupId: cleanupId,
      ensureRecord: false,
      deleteDatabase,
    });
    const pending = cleanup.pending;
    const claimed = cleanup.claimed;
    const ok = !pending;
    if (ok) completed += 1;
    else if (claimed) failed += 1;
    else deferred += 1;
    results.push({
      companyId,
      operation,
      dbName,
      ok,
      claimed,
      pending,
      notFound: cleanup.notFound,
    });
  }
  const pendingResult = await db.execute({
    sql: `SELECT COUNT(*) AS count
          FROM company_database_cleanups
          WHERE status != 'completed'`,
    args: [],
  });
  const pendingRow = pendingResult.rows[0];
  if (!pendingRow)
    throw new Error(
      'Database row invariant violation: company cleanup count row is required',
    );
  return {
    selected: result.rows.length,
    attempted,
    completed,
    failed,
    deferred,
    pending: readRequiredDbInteger(
      pendingRow.count,
      'company_database_cleanups.pending_count',
    ),
    skippedByBudget,
    results,
  };
};
