import { ApiError } from '../http';
import type { DbClient } from '../db/types';
import type { AuthSessionSnapshot } from '../security/auth';
import { runHostSettingsCompanyUpdate } from './settingsRoute';
import {
  assertCompanyOvertimeEnabled,
  processOvertimeReconciliationJob,
  readOvertimePolicies,
  saveOvertimePolicyAndQueueReconciliation,
  todayISOInTimeZone,
} from '../overtimePolicies';

export const updateHostOvertimePolicy = async (
  db: DbClient,
  companyId: string,
  session: AuthSessionSnapshot,
  input: { overtimeStartTime: string; effectiveFrom?: string },
) => {
  const effectiveFrom = input.effectiveFrom ?? todayISOInTimeZone();
  const now = Date.now();
  const today = todayISOInTimeZone();
  const savedPolicy = await runHostSettingsCompanyUpdate(
    db,
    companyId,
    session,
    async (tx) => {
      await assertCompanyOvertimeEnabled(tx, companyId);
      return saveOvertimePolicyAndQueueReconciliation(tx, {
        companyId,
        overtimeStartTime: input.overtimeStartTime,
        effectiveFrom,
        now,
      });
    },
  );
  let recalcResult = { updatedCount: 0, completed: false };
  let reconciliationError = '';
  const reconciliationJob = savedPolicy.reconciliationJob;
  if (savedPolicy.effectiveFrom <= today) {
    try {
      if (!reconciliationJob?.id || !reconciliationJob.companyGenerationId) {
        throw new ApiError(
          409,
          '残業再計算ジョブの状態が変更されています。再読み込みしてからやり直してください',
          'overtime_reconciliation_identity_required',
        );
      }
      recalcResult = await processOvertimeReconciliationJob(db, {
        companyId,
        effectiveFrom: savedPolicy.effectiveFrom,
        jobId: reconciliationJob.id,
        expectedCompanyGenerationId: reconciliationJob.companyGenerationId,
      });
    } catch (error) {
      reconciliationError = String(
        error instanceof Error ? error.message : error,
      ).slice(0, 300);
    }
  }

  let overtimePolicies: Awaited<ReturnType<typeof readOvertimePolicies>> = [];
  let policyHistoryReadError = false;
  try {
    overtimePolicies = await readOvertimePolicies(db, companyId);
  } catch {
    policyHistoryReadError = true;
  }

  const status =
    savedPolicy.effectiveFrom > today
      ? 'scheduled'
      : recalcResult.completed
        ? 'completed'
        : reconciliationError
          ? 'failed'
          : reconciliationJob?.status || 'pending';
  return {
    overtimeStartTime: savedPolicy.overtimeStartTime,
    overtimePolicies,
    reconciliation: { status, policyHistoryReadError },
  };
};
