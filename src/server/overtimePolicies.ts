import { ApiError } from './http';
import { createId } from './id';
import { assertNoActiveCompanyWriteLeases } from './companyWriteLease';
import {
  readNullableDbInteger,
  readNullableDbString,
  readRequiredDbBoolean,
  readRequiredDbEnum,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import type { DbExecutor } from './db/types';
import { OVERTIME_RECONCILIATION_STATUSES } from '../utils/runtimeContracts';
import {
  assertValidOvertimePolicyDate,
  normalizeOvertimePolicyInput,
  readNextOvertimePolicyEffectiveFrom,
  readOvertimePolicies,
  readStoredOvertimePolicyDate,
  readStoredOvertimePolicyRevision,
  todayISOInTimeZone,
} from './overtimePolicyCore';
import type { OvertimePolicy } from './overtimePolicyCore';

export {
  readOvertimePolicies,
  readOvertimePolicyForDate,
  resolveOvertimePolicyForDateFromPolicies,
  todayISOInTimeZone,
} from './overtimePolicyCore';

export {
  processOvertimeReconciliationJob,
  retryPendingOvertimeReconciliations,
} from './overtimeReconciliation';

export const assertCompanyOvertimeEnabled = async (
  db: DbExecutor,
  companyId: string,
): Promise<void> => {
  const row = (
    await db.execute({
      sql: 'SELECT overtime_enabled FROM companies WHERE id = ? LIMIT 1',
      args: [companyId],
    })
  ).rows[0];
  if (!row) {
    throw new ApiError(404, '会社が見つかりません', 'company_not_found');
  }
  if (
    !readRequiredDbBoolean(row.overtime_enabled, 'companies.overtime_enabled')
  ) {
    throw new ApiError(
      403,
      'この会社では残業設定が許可されていません',
      'overtime_not_enabled',
    );
  }
};

export { OVERTIME_RECONCILIATION_STATUSES };

type ReconciliationStatus = (typeof OVERTIME_RECONCILIATION_STATUSES)[number];
type CanonicalOvertimePolicyInput = Omit<
  OvertimePolicy,
  'companyId' | 'revision'
>;

type OvertimeReconciliationJob = {
  id: string;
  companyId: string;
  companyGenerationId: string;
  effectiveFrom: string;
  status: ReconciliationStatus;
  attemptCount: number;
  lastError: string | null;
  policyRevision: number;
  cursorDate: string | null;
  cursorId: string | null;
  updatedRecordCount: number;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
};

type QueuedOvertimeReconciliationJob = {
  id: string;
  companyId: string;
  companyGenerationId: string;
  effectiveFrom: string;
  status: 'pending';
  policyRevision: number;
  updatedRecordCount: number;
};

const serializeOvertimeReconciliationJob = (
  row: Record<string, unknown>,
): OvertimeReconciliationJob => ({
  id: readRequiredDbNonEmptyString(row.id, 'overtime_reconciliation_jobs.id'),
  companyId: readRequiredDbNonEmptyString(
    row.company_id,
    'overtime_reconciliation_jobs.company_id',
  ),
  companyGenerationId: readRequiredDbNonEmptyString(
    row.company_generation_id,
    'overtime_reconciliation_jobs.company_generation_id',
  ),
  effectiveFrom: readStoredOvertimePolicyDate(
    row.effective_from,
    'overtime_reconciliation_jobs.effective_from',
  ),
  status: readRequiredDbEnum(
    row.status,
    'overtime_reconciliation_jobs.status',
    OVERTIME_RECONCILIATION_STATUSES,
  ),
  attemptCount: readRequiredDbInteger(
    row.attempt_count,
    'overtime_reconciliation_jobs.attempt_count',
  ),
  lastError: readNullableDbString(
    row.last_error,
    'overtime_reconciliation_jobs.last_error',
  ),
  policyRevision: readStoredOvertimePolicyRevision(
    row.policy_revision,
    'overtime_reconciliation_jobs.policy_revision',
  ),
  cursorDate: readNullableDbString(
    row.cursor_date,
    'overtime_reconciliation_jobs.cursor_date',
  ),
  cursorId: readNullableDbString(
    row.cursor_id,
    'overtime_reconciliation_jobs.cursor_id',
  ),
  updatedRecordCount: readRequiredDbInteger(
    row.updated_record_count,
    'overtime_reconciliation_jobs.updated_record_count',
  ),
  createdAt: readRequiredDbInteger(
    row.created_at,
    'overtime_reconciliation_jobs.created_at',
  ),
  updatedAt: readRequiredDbInteger(
    row.updated_at,
    'overtime_reconciliation_jobs.updated_at',
  ),
  completedAt: readNullableDbInteger(
    row.completed_at,
    'overtime_reconciliation_jobs.completed_at',
  ),
});

const createCanonicalOvertimePolicyUpsertStatement = (
  companyId: string,
  policy: CanonicalOvertimePolicyInput,
) => ({
  sql: `INSERT INTO company_overtime_policies
        (company_id, effective_from, overtime_enabled, overtime_start_time)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(company_id, effective_from) DO UPDATE SET
          overtime_enabled = excluded.overtime_enabled,
          overtime_start_time = excluded.overtime_start_time,
          revision = company_overtime_policies.revision + 1`,
  args: [
    companyId,
    policy.effectiveFrom,
    policy.overtimeEnabled ? 1 : 0,
    policy.overtimeStartTime,
  ],
});

export const createOvertimePolicyUpsertStatement = ({
  companyId,
  overtimeEnabled,
  overtimeStartTime,
}: {
  companyId: string;
  overtimeEnabled: 0 | 1;
  overtimeStartTime: string;
}) =>
  createCanonicalOvertimePolicyUpsertStatement(companyId, {
    effectiveFrom: todayISOInTimeZone(),
    overtimeEnabled: overtimeEnabled === 1,
    overtimeStartTime,
  });

const createOvertimeReconciliationJobStatement = ({
  companyId,
  effectiveFrom,
  policyRevision,
  now,
}: {
  companyId: string;
  effectiveFrom: string;
  policyRevision: number;
  now: number;
}) => ({
  sql: `INSERT INTO overtime_reconciliation_jobs
        (id, company_id, company_generation_id, effective_from, status, claim_token, claim_expires_at, attempt_count, last_error, policy_revision, cursor_date, cursor_id, updated_record_count, created_at, updated_at, completed_at)
        VALUES (?, ?, (SELECT generation_id FROM companies WHERE id = ? LIMIT 1), ?, 'pending', NULL, NULL, 0, NULL, ?, NULL, NULL, 0, ?, ?, NULL)
        ON CONFLICT(company_id, effective_from) DO UPDATE SET
          company_generation_id = excluded.company_generation_id,
          status = 'pending',
          claim_token = NULL,
          claim_expires_at = NULL,
          last_error = NULL,
          policy_revision = excluded.policy_revision,
          cursor_date = NULL,
          cursor_id = NULL,
          updated_record_count = 0,
          updated_at = excluded.updated_at,
          completed_at = NULL
        RETURNING id, company_id, company_generation_id, effective_from, status, policy_revision, updated_record_count`,
  args: [
    createId('overtime_reconcile'),
    companyId,
    companyId,
    effectiveFrom,
    policyRevision,
    now,
    now,
  ],
});

export const readOvertimeReconciliationJobs = async (
  db: DbExecutor,
  companyId: string,
): Promise<OvertimeReconciliationJob[]> => {
  const result = await db.execute({
    sql: `SELECT id, company_id, company_generation_id, effective_from, status, attempt_count, last_error, policy_revision, cursor_date, cursor_id, updated_record_count, created_at, updated_at, completed_at
          FROM overtime_reconciliation_jobs
          WHERE company_id = ?
          ORDER BY updated_at DESC, id ASC`,
    args: [companyId],
  });
  return result.rows.map((row) => serializeOvertimeReconciliationJob(row));
};

export const assertNoPendingOvertimeReconciliationForRange = async (
  managementDb: DbExecutor,
  {
    companyId,
    start,
    endExclusive,
  }: { companyId: string; start: unknown; endExclusive: unknown },
): Promise<void> => {
  const normalizedStart = assertValidOvertimePolicyDate(start);
  const normalizedEndExclusive = assertValidOvertimePolicyDate(endExclusive);
  if (normalizedEndExclusive <= normalizedStart)
    throw new ApiError(400, '締め期間が不正です', 'invalid_monthly_lock_range');

  const jobsResult = await managementDb.execute({
    sql: `SELECT effective_from, status
          FROM overtime_reconciliation_jobs
          WHERE company_id = ? AND status IN ('pending', 'processing', 'failed')
          ORDER BY effective_from ASC`,
    args: [companyId],
  });
  if (!jobsResult.rows.length) return;
  const policies = await readOvertimePolicies(managementDb, companyId);
  const blockingJob = jobsResult.rows.find((job) => {
    readRequiredDbEnum(job.status, 'overtime_reconciliation_jobs.status', [
      'pending',
      'processing',
      'failed',
    ] as const);
    const effectiveFrom = readStoredOvertimePolicyDate(
      job.effective_from,
      'overtime_reconciliation_jobs.effective_from',
    );
    const nextEffectiveFrom = readNextOvertimePolicyEffectiveFrom(
      policies,
      effectiveFrom,
    );
    return (
      effectiveFrom < normalizedEndExclusive &&
      (!nextEffectiveFrom || nextEffectiveFrom > normalizedStart)
    );
  });
  if (blockingJob)
    throw new ApiError(
      423,
      'この締め期間には残業再計算が未完了の勤怠があります。再計算完了後に締めてください',
      'overtime_reconciliation_in_progress',
    );
};

export const saveOvertimePolicyAndQueueReconciliation = async (
  db: DbExecutor,
  {
    companyId,
    overtimeStartTime,
    effectiveFrom = todayISOInTimeZone(),
    now = Date.now(),
  }: {
    companyId: string;
    overtimeStartTime: string;
    effectiveFrom?: string;
    now?: number;
  },
): Promise<
  Omit<OvertimePolicy, 'companyId'> & {
    reconciliationJob: QueuedOvertimeReconciliationJob | null;
  }
> => {
  await assertNoActiveCompanyWriteLeases(db, companyId);
  const policy = normalizeOvertimePolicyInput({
    overtimeEnabled: true,
    overtimeStartTime,
    effectiveFrom,
    allowPast: false,
  });
  await db.execute(
    createCanonicalOvertimePolicyUpsertStatement(companyId, policy),
  );

  const revisionResult = await db.execute({
    sql: `SELECT revision
          FROM company_overtime_policies
          WHERE company_id = ? AND effective_from = ?
          LIMIT 1`,
    args: [companyId, policy.effectiveFrom],
  });
  const revisionRow = revisionResult.rows[0];
  if (!revisionRow)
    throw new ApiError(
      409,
      '残業設定のrevisionを確認できませんでした。再読み込みしてからやり直してください',
      'overtime_policy_revision_required',
    );
  const policyRevision = readStoredOvertimePolicyRevision(
    revisionRow.revision,
    'company_overtime_policies.revision',
  );
  const today = todayISOInTimeZone();
  let reconciliationJob: QueuedOvertimeReconciliationJob | null = null;
  if (policy.effectiveFrom <= today) {
    const jobResult = await db.execute(
      createOvertimeReconciliationJobStatement({
        companyId,
        effectiveFrom: policy.effectiveFrom,
        policyRevision,
        now,
      }),
    );
    const jobRow = jobResult.rows[0];
    if (!jobRow)
      throw new ApiError(
        409,
        '残業再計算ジョブの状態が変更されています。再読み込みしてからやり直してください',
        'overtime_reconciliation_identity_required',
      );
    reconciliationJob = {
      id: readRequiredDbNonEmptyString(
        jobRow.id,
        'overtime_reconciliation_jobs.id',
      ),
      companyId: readRequiredDbNonEmptyString(
        jobRow.company_id,
        'overtime_reconciliation_jobs.company_id',
      ),
      companyGenerationId: readRequiredDbNonEmptyString(
        jobRow.company_generation_id,
        'overtime_reconciliation_jobs.company_generation_id',
      ),
      effectiveFrom: readStoredOvertimePolicyDate(
        jobRow.effective_from,
        'overtime_reconciliation_jobs.effective_from',
      ),
      status: readRequiredDbEnum(
        jobRow.status,
        'overtime_reconciliation_jobs.status',
        ['pending'] as const,
      ),
      policyRevision: readStoredOvertimePolicyRevision(
        jobRow.policy_revision,
        'overtime_reconciliation_jobs.policy_revision',
      ),
      updatedRecordCount: readRequiredDbInteger(
        jobRow.updated_record_count,
        'overtime_reconciliation_jobs.updated_record_count',
      ),
    };
  }
  return { ...policy, revision: policyRevision, reconciliationJob };
};
