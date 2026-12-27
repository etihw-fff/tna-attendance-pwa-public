import { runBestEffort } from './bestEffort';
import { calcWorkMinuteBreakdown } from './attendance';
import { runCompanyDbWriteTransaction } from './companyDbTransaction';
import { getEnsuredCompanyDb } from './db/company';
import {
  readNullableDbString,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import { createId } from './id';
import {
  acquireCompanyWriteLease,
  releaseCompanyWriteLease,
} from './companyWriteLease';
import { assertValidCompanyGenerationId } from './companyGeneration';
import {
  assertValidOvertimePolicyDate,
  readNextOvertimePolicyEffectiveFrom,
  readOvertimePolicies,
  readStoredOvertimePolicyRevision,
  resolveOvertimePolicyForDateFromPolicies,
} from './overtimePolicyCore';
import type { OvertimePolicy } from './overtimePolicyCore';
import type { DbClient, DbExecutor } from './db/types';

type ReconciliationChunk = {
  updatedCount: number;
  processedCount: number;
  completed: boolean;
  cursorDate: string | null;
  cursorId: string | null;
};

type ReconciliationClaim = {
  claimToken: string;
  policyRevision: number;
  companyGenerationId: string;
  cursorDate: string | null;
  cursorId: string | null;
};

type CompanyDbGetter = (
  companyId: string,
  options: { expectedCompanyGenerationId: string },
) => Promise<DbClient>;

type ReconciliationResult = {
  claimed: boolean;
  updatedCount: number;
  completed: boolean;
  skippedByBudget?: number;
};

type PendingReconciliationCandidate = {
  id: string;
  companyId: string;
  companyGenerationId: string;
  effectiveFrom: string;
};

const RECONCILIATION_ERROR_MAX_LENGTH = 500;
const OVERTIME_RECONCILIATION_CLAIM_LEASE_MS = 5 * 60 * 1000;
const OVERTIME_RECONCILIATION_MIN_REMAINING_MS = 1_000;
const OVERTIME_RECONCILIATION_DEFAULT_CHUNK_SIZE = 100;
const OVERTIME_RECONCILIATION_DEFAULT_JOB_LIMIT = 5;
const OVERTIME_RECONCILIATION_MAX_JOB_LIMIT = 50;

const serializeErrorMessage = (error: unknown): string =>
  String(error instanceof Error ? error.message : error).slice(
    0,
    RECONCILIATION_ERROR_MAX_LENGTH,
  );

const resolveChunkSizeLimit = (size: number): number => {
  if (!Number.isInteger(size) || size < 1) {
    return OVERTIME_RECONCILIATION_DEFAULT_CHUNK_SIZE;
  }
  return Math.min(size, 500);
};

const resolveJobLimit = (limit: number): number => {
  if (!Number.isInteger(limit) || limit < 1) {
    return OVERTIME_RECONCILIATION_DEFAULT_JOB_LIMIT;
  }
  return Math.min(limit, OVERTIME_RECONCILIATION_MAX_JOB_LIMIT);
};

const hasMaintenanceBudget = ({
  deadline = 0,
  minRemainingMs = OVERTIME_RECONCILIATION_MIN_REMAINING_MS,
}: { deadline?: number; minRemainingMs?: number } = {}): boolean =>
  !deadline || Date.now() + minRemainingMs <= deadline;

const readStoredNullableCursorDate = (value: unknown): string | null => {
  const date = readNullableDbString(
    value,
    'overtime_reconciliation_jobs.cursor_date',
  );
  return date === null ? null : assertValidOvertimePolicyDate(date);
};

const readPendingReconciliationCandidate = (
  row: Record<string, unknown>,
): PendingReconciliationCandidate => ({
  id: readRequiredDbNonEmptyString(row.id, 'overtime_reconciliation_jobs.id'),
  companyId: readRequiredDbNonEmptyString(
    row.company_id,
    'overtime_reconciliation_jobs.company_id',
  ),
  companyGenerationId: assertValidCompanyGenerationId(
    readRequiredDbNonEmptyString(
      row.company_generation_id,
      'overtime_reconciliation_jobs.company_generation_id',
    ),
  ),
  effectiveFrom: assertValidOvertimePolicyDate(
    readRequiredDbNonEmptyString(
      row.effective_from,
      'overtime_reconciliation_jobs.effective_from',
    ),
  ),
});

const recalculateUnlockedRecordsChunk = async (
  companyDb: DbExecutor,
  {
    effectiveFrom,
    effectiveUntilExclusive = null,
    cursorDate = null,
    cursorId = null,
    chunkSize = OVERTIME_RECONCILIATION_DEFAULT_CHUNK_SIZE,
    policySnapshot = [],
  }: {
    effectiveFrom: string;
    effectiveUntilExclusive?: string | null;
    cursorDate?: string | null;
    cursorId?: string | null;
    chunkSize?: number;
    policySnapshot?: OvertimePolicy[];
  },
): Promise<ReconciliationChunk> => {
  const startDate = effectiveFrom;
  const endExclusive = effectiveUntilExclusive;
  if (endExclusive && endExclusive <= startDate) {
    throw new Error('Overtime reconciliation range is invalid');
  }
  const limitedChunkSize = resolveChunkSizeLimit(chunkSize);
  const currentCursorDate = cursorDate;
  const currentCursorId = cursorId;
  const recordResult = await companyDb.execute({
    sql: `SELECT id, date, clock_in, clock_out, break_minutes
          FROM attendance_records
          WHERE date >= ?
            AND (? IS NULL OR date < ?)
            AND (? IS NULL OR date > ? OR (date = ? AND id > ?))
          ORDER BY date ASC, id ASC
          LIMIT ?`,
    args: [
      startDate,
      endExclusive,
      endExclusive,
      currentCursorDate,
      currentCursorDate,
      currentCursorDate,
      currentCursorId,
      limitedChunkSize,
    ],
  });
  const lockResult = await companyDb.execute({
    sql: 'SELECT start_date, end_exclusive FROM monthly_locks',
    args: [],
  });
  const lockedRanges = lockResult.rows.map((lock) => ({
    start: assertValidOvertimePolicyDate(
      readRequiredDbNonEmptyString(lock.start_date, 'monthly_locks.start_date'),
    ),
    endExclusive: assertValidOvertimePolicyDate(
      readRequiredDbNonEmptyString(
        lock.end_exclusive,
        'monthly_locks.end_exclusive',
      ),
    ),
  }));
  const isLockedDate = (date: string): boolean =>
    lockedRanges.some(
      (range) => range.start <= date && date < range.endExclusive,
    );
  let updatedCount = 0;
  let lastCursorDate = currentCursorDate;
  let lastCursorId = currentCursorId;
  for (const record of recordResult.rows) {
    const recordDate = assertValidOvertimePolicyDate(
      readRequiredDbNonEmptyString(record.date, 'attendance_records.date'),
    );
    const recordId = readRequiredDbNonEmptyString(
      record.id,
      'attendance_records.id',
    );
    const breakMinutes = readRequiredDbInteger(
      record.break_minutes,
      'attendance_records.break_minutes',
    );
    lastCursorDate = recordDate;
    lastCursorId = recordId;
    if (isLockedDate(recordDate)) continue;
    const policy = resolveOvertimePolicyForDateFromPolicies(policySnapshot, {
      date: recordDate,
    });
    const breakdown = calcWorkMinuteBreakdown(
      {
        clockIn: record.clock_in,
        clockOut: record.clock_out,
        breakMinutes,
      },
      policy,
    );
    await companyDb.execute({
      sql: `UPDATE attendance_records
            SET overtime_work_minutes = ?, updated_at = ?
            WHERE id = ?`,
      args: [breakdown.overtimeWorkMinutes, Date.now(), recordId],
    });
    updatedCount += 1;
  }
  return {
    updatedCount,
    processedCount: recordResult.rows.length,
    completed: recordResult.rows.length < limitedChunkSize,
    cursorDate: lastCursorDate,
    cursorId: lastCursorId,
  };
};

const claimOvertimeReconciliationJob = async (
  db: DbExecutor,
  {
    companyId,
    effectiveFrom,
    jobId,
    companyGenerationId,
    now = Date.now(),
  }: {
    companyId: string;
    effectiveFrom: string;
    jobId: string;
    companyGenerationId: string;
    now?: number;
  },
): Promise<ReconciliationClaim | null> => {
  const claimToken = createId('overtime_reconcile_claim');
  const claimExpiresAt = now + OVERTIME_RECONCILIATION_CLAIM_LEASE_MS;
  const result = await db.execute({
    sql: `UPDATE overtime_reconciliation_jobs
          SET status = 'processing',
              claim_token = ?,
              claim_expires_at = ?,
              last_error = NULL,
              updated_at = ?
          WHERE company_id = ? AND effective_from = ?
            AND id = ?
            AND company_generation_id = ?
            AND company_generation_id = (SELECT generation_id FROM companies WHERE id = overtime_reconciliation_jobs.company_id LIMIT 1)
            AND NOT EXISTS (
              SELECT 1
              FROM overtime_reconciliation_jobs active_job
              WHERE active_job.company_id = ?
                AND active_job.effective_from <> ?
                AND active_job.status = 'processing'
                AND active_job.claim_expires_at > ?
            )
            AND (
              status IN ('pending', 'failed')
              OR (status = 'processing' AND (claim_expires_at IS NULL OR claim_expires_at <= ?))
            )
          RETURNING company_generation_id, policy_revision, cursor_date, cursor_id`,
    args: [
      claimToken,
      claimExpiresAt,
      now,
      companyId,
      effectiveFrom,
      jobId,
      companyGenerationId,
      companyId,
      effectiveFrom,
      now,
      now,
    ],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    claimToken,
    policyRevision: readStoredOvertimePolicyRevision(
      row.policy_revision,
      'overtime_reconciliation_jobs.policy_revision',
    ),
    companyGenerationId: assertValidCompanyGenerationId(
      readRequiredDbNonEmptyString(
        row.company_generation_id,
        'overtime_reconciliation_jobs.company_generation_id',
      ),
    ),
    cursorDate: readStoredNullableCursorDate(row.cursor_date),
    cursorId: readNullableDbString(
      row.cursor_id,
      'overtime_reconciliation_jobs.cursor_id',
    ),
  };
};

const releaseOvertimeReconciliationClaim = async (
  db: DbExecutor,
  {
    companyId,
    effectiveFrom,
    claimToken,
    policyRevision,
    now = Date.now(),
  }: {
    companyId: string;
    effectiveFrom: string;
    claimToken: string;
    policyRevision: number;
    now?: number;
  },
): Promise<void> => {
  await db.execute({
    sql: `UPDATE overtime_reconciliation_jobs
          SET status = 'pending',
              claim_token = NULL,
              claim_expires_at = NULL,
              updated_at = ?
          WHERE company_id = ? AND effective_from = ? AND claim_token = ? AND policy_revision = ?`,
    args: [now, companyId, effectiveFrom, claimToken, policyRevision],
  });
};

const isOvertimeReconciliationClaimCurrent = async (
  db: DbExecutor,
  {
    companyId,
    effectiveFrom,
    claimToken,
    policyRevision,
  }: {
    companyId: string;
    effectiveFrom: string;
    claimToken: string;
    policyRevision: number;
  },
): Promise<boolean> => {
  const result = await db.execute({
    sql: `SELECT id FROM overtime_reconciliation_jobs
          WHERE company_id = ? AND effective_from = ? AND claim_token = ? AND policy_revision = ?
          LIMIT 1`,
    args: [companyId, effectiveFrom, claimToken, policyRevision],
  });
  return Boolean(result.rows[0]);
};

const updateOvertimeReconciliationProgress = async (
  db: DbExecutor,
  {
    companyId,
    effectiveFrom,
    claimToken,
    policyRevision,
    chunk,
    now = Date.now(),
  }: {
    companyId: string;
    effectiveFrom: string;
    claimToken: string;
    policyRevision: number;
    chunk: ReconciliationChunk;
    now?: number;
  },
): Promise<boolean> => {
  const result = await db.execute({
    sql: `UPDATE overtime_reconciliation_jobs
          SET status = ?,
              claim_token = NULL,
              claim_expires_at = NULL,
              attempt_count = attempt_count + 1,
              last_error = NULL,
              cursor_date = ?,
              cursor_id = ?,
              updated_record_count = updated_record_count + ?,
              updated_at = ?,
              completed_at = ?
          WHERE company_id = ? AND effective_from = ? AND claim_token = ? AND policy_revision = ?`,
    args: [
      chunk.completed ? 'completed' : 'pending',
      chunk.completed ? null : chunk.cursorDate,
      chunk.completed ? null : chunk.cursorId,
      chunk.updatedCount,
      now,
      chunk.completed ? now : null,
      companyId,
      effectiveFrom,
      claimToken,
      policyRevision,
    ],
  });
  return result.rowsAffected === 1;
};

export const processOvertimeReconciliationJob = async (
  managementDb: DbClient,
  {
    companyId,
    effectiveFrom,
    jobId,
    expectedCompanyGenerationId,
    chunkSize = OVERTIME_RECONCILIATION_DEFAULT_CHUNK_SIZE,
    deadline = 0,
    minRemainingMs = OVERTIME_RECONCILIATION_MIN_REMAINING_MS,
    getCompanyDb = getEnsuredCompanyDb,
  }: {
    companyId: string;
    effectiveFrom: string;
    jobId: string;
    expectedCompanyGenerationId: string;
    chunkSize?: number;
    deadline?: number;
    minRemainingMs?: number;
    getCompanyDb?: CompanyDbGetter;
  },
): Promise<ReconciliationResult> => {
  const limitedChunkSize = resolveChunkSizeLimit(chunkSize);
  const claim = await claimOvertimeReconciliationJob(managementDb, {
    companyId,
    effectiveFrom,
    jobId,
    companyGenerationId: expectedCompanyGenerationId,
  });
  if (!claim) return { claimed: false, updatedCount: 0, completed: false };
  if (!hasMaintenanceBudget({ deadline, minRemainingMs })) {
    await releaseOvertimeReconciliationClaim(managementDb, {
      companyId,
      effectiveFrom,
      claimToken: claim.claimToken,
      policyRevision: claim.policyRevision,
    });
    return {
      claimed: true,
      updatedCount: 0,
      completed: false,
      skippedByBudget: 1,
    };
  }

  let writeLease: { id: string } | null = null;
  try {
    writeLease = await acquireCompanyWriteLease(managementDb, {
      companyId,
      purpose: `overtime-reconciliation:${effectiveFrom}`,
      leaseMs: OVERTIME_RECONCILIATION_CLAIM_LEASE_MS,
      expectedCompanyGenerationId: claim.companyGenerationId,
    });

    const policySnapshot = await readOvertimePolicies(managementDb, companyId);
    const targetPolicy = policySnapshot.find(
      (policy) => policy.effectiveFrom === effectiveFrom,
    );
    const nextEffectiveFrom = readNextOvertimePolicyEffectiveFrom(
      policySnapshot,
      effectiveFrom,
    );
    if (
      !targetPolicy ||
      targetPolicy.revision !== claim.policyRevision ||
      !(await isOvertimeReconciliationClaimCurrent(managementDb, {
        companyId,
        effectiveFrom,
        claimToken: claim.claimToken,
        policyRevision: claim.policyRevision,
      }))
    ) {
      await releaseOvertimeReconciliationClaim(managementDb, {
        companyId,
        effectiveFrom,
        claimToken: claim.claimToken,
        policyRevision: claim.policyRevision,
      });
      return {
        claimed: true,
        updatedCount: 0,
        completed: false,
      };
    }

    const expectedCompanyGenerationId = claim.companyGenerationId;
    const companyDb = await getCompanyDb(companyId, {
      expectedCompanyGenerationId,
    });
    const result = await runCompanyDbWriteTransaction(
      companyDb,
      companyId,
      (tx) =>
        recalculateUnlockedRecordsChunk(tx, {
          effectiveFrom,
          effectiveUntilExclusive: nextEffectiveFrom,
          cursorDate: claim.cursorDate,
          cursorId: claim.cursorId,
          chunkSize: limitedChunkSize,
          policySnapshot,
        }),
      { managementDb, expectedCompanyGenerationId },
    );
    const saved = await updateOvertimeReconciliationProgress(managementDb, {
      companyId,
      effectiveFrom,
      claimToken: claim.claimToken,
      policyRevision: claim.policyRevision,
      chunk: result,
    });
    if (!saved) {
      return {
        claimed: true,
        updatedCount: result.updatedCount,
        completed: false,
      };
    }
    return {
      claimed: true,
      updatedCount: result.updatedCount,
      completed: result.completed,
    };
  } catch (error) {
    const now = Date.now();
    await managementDb
      .execute({
        sql: `UPDATE overtime_reconciliation_jobs
            SET status = 'failed',
                claim_token = NULL,
                claim_expires_at = NULL,
                attempt_count = attempt_count + 1,
                last_error = ?,
                updated_at = ?
            WHERE company_id = ? AND effective_from = ? AND claim_token = ? AND policy_revision = ?`,
        args: [
          serializeErrorMessage(error),
          now,
          companyId,
          effectiveFrom,
          claim.claimToken,
          claim.policyRevision,
        ],
      })
      .catch((checkpointError: unknown) => {
        console.error(
          JSON.stringify({
            event: 'overtime_reconciliation_failure_checkpoint_failed',
            companyId,
            effectiveFrom,
            error: serializeErrorMessage(checkpointError),
          }),
        );
      });
    throw error;
  } finally {
    const leaseToRelease = writeLease;
    if (leaseToRelease) {
      await runBestEffort(
        'overtime_reconciliation_write_lease_release_failed',
        () => releaseCompanyWriteLease(managementDb, leaseToRelease.id),
        { companyId, leaseId: leaseToRelease.id },
      );
    }
  }
};

export const retryPendingOvertimeReconciliations = async (
  managementDb: DbClient,
  {
    limit = OVERTIME_RECONCILIATION_DEFAULT_JOB_LIMIT,
    deadline = 0,
    minRemainingMs = 5_000,
    getCompanyDb = getEnsuredCompanyDb,
  }: {
    limit?: number;
    deadline?: number;
    minRemainingMs?: number;
    getCompanyDb?: CompanyDbGetter;
  } = {},
) => {
  const normalizedLimit = resolveJobLimit(limit);
  const selectionNow = Date.now();
  const candidateResult = await managementDb.execute({
    sql: `SELECT jobs.id, jobs.company_id, jobs.company_generation_id, jobs.effective_from
          FROM overtime_reconciliation_jobs jobs
          WHERE (
            jobs.status IN ('pending', 'failed')
            OR (jobs.status = 'processing' AND (jobs.claim_expires_at IS NULL OR jobs.claim_expires_at <= ?))
          )
            AND NOT EXISTS (
              SELECT 1 FROM overtime_reconciliation_jobs active_job
              WHERE active_job.company_id = jobs.company_id
                AND active_job.effective_from <> jobs.effective_from
                AND active_job.status = 'processing'
                AND active_job.claim_expires_at > ?
            )
          ORDER BY jobs.updated_at ASC
          LIMIT ?`,
    args: [selectionNow, selectionNow, normalizedLimit],
  });
  let candidates = candidateResult.rows.map(readPendingReconciliationCandidate);
  const selected = candidates.length;
  const errors: Array<{
    companyId: string;
    effectiveFrom: string;
    error: string;
  }> = [];
  let attempted = 0;
  let completed = 0;
  let failed = 0;
  let updatedRecordCount = 0;
  let skippedByBudget = 0;

  while (
    candidates.length &&
    (!deadline || Date.now() + minRemainingMs <= deadline)
  ) {
    const nextCandidates: PendingReconciliationCandidate[] = [];
    let progressed = false;
    let budgetExhausted = false;

    for (let index = 0; index < candidates.length; index += 1) {
      if (deadline && Date.now() + minRemainingMs > deadline) {
        skippedByBudget += candidates.length - index;
        nextCandidates.push(...candidates.slice(index));
        budgetExhausted = true;
        break;
      }

      const candidate = candidates[index];
      attempted += 1;
      try {
        const reconciliation = await processOvertimeReconciliationJob(
          managementDb,
          {
            companyId: candidate.companyId,
            effectiveFrom: candidate.effectiveFrom,
            jobId: candidate.id,
            expectedCompanyGenerationId: candidate.companyGenerationId,
            deadline,
            minRemainingMs,
            getCompanyDb,
          },
        );
        updatedRecordCount += reconciliation.updatedCount;
        skippedByBudget += reconciliation.skippedByBudget ?? 0;

        if (reconciliation.skippedByBudget) {
          nextCandidates.push(candidate, ...candidates.slice(index + 1));
          skippedByBudget += candidates.length - (index + 1);
          budgetExhausted = true;
          break;
        }
        if (!reconciliation.claimed) continue;

        progressed = true;
        if (reconciliation.completed) completed += 1;
        else nextCandidates.push(candidate);
      } catch (error) {
        failed += 1;
        errors.push({
          companyId: candidate.companyId,
          effectiveFrom: candidate.effectiveFrom,
          error: serializeErrorMessage(error),
        });
      }
    }

    candidates = nextCandidates;
    if (budgetExhausted || !progressed) break;
  }

  const pendingResult = await managementDb.execute({
    sql: `SELECT COUNT(*) AS count
          FROM overtime_reconciliation_jobs
          WHERE status IN ('pending', 'failed', 'processing')`,
    args: [],
  });
  const pendingRow = pendingResult.rows[0];
  if (!pendingRow)
    throw new Error(
      'Database row invariant violation: overtime_reconciliation_jobs count row is required',
    );

  return {
    selected,
    attempted,
    completed,
    failed,
    updatedRecordCount,
    pending: readRequiredDbInteger(
      pendingRow.count,
      'overtime_reconciliation_jobs.count',
    ),
    skippedByBudget,
    errors,
  };
};
