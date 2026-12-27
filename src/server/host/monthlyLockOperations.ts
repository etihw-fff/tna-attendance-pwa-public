import { getEnsuredCompanyDb } from '../db/company';
import type { DbClient } from '../db/types';
import { readCompanyPolicy } from '../companyPolicy';
import { runCompanyDbWriteTransaction } from '../companyDbTransaction';
import { withCompanyWriteLease } from '../companyWriteLease';
import {
  deleteMonthlyLock,
  readMonthlyLock,
  readMonthlyRangeForPeriod,
  upsertMonthlyLock,
} from '../monthlyLocks';
import { assertNoPendingOvertimeReconciliationForRange } from '../overtimePolicies';
import type { AuthSessionSnapshot } from '../security/auth';

export const setHostMonthlyLockState = async (
  managementDb: DbClient,
  {
    companyId,
    period,
    locked,
    session,
  }: {
    companyId: string;
    period: string;
    locked: boolean;
    session: AuthSessionSnapshot;
  },
) => {
  const expectedCompanyGenerationId = session.company_generation_id;
  return withCompanyWriteLease(
    managementDb,
    {
      companyId,
      actorType: 'host',
      actorId: session.actor_id,
      sessionId: session.id,
      purpose: 'monthly-lock',
    },
    async () => {
      const companyDb = await getEnsuredCompanyDb(companyId, {
        expectedCompanyGenerationId,
      });
      if (locked) {
        const existing = await readMonthlyLock(companyDb, {
          companyId,
          period,
        });
        if (existing) return existing;
        const company = await readCompanyPolicy(managementDb, companyId);
        return runCompanyDbWriteTransaction(
          companyDb,
          companyId,
          async (tx) => {
            const range = await readMonthlyRangeForPeriod(tx, {
              companyId,
              period,
              closingDay: company.closingDay,
            });
            await assertNoPendingOvertimeReconciliationForRange(managementDb, {
              companyId,
              start: range.start,
              endExclusive: range.endExclusive,
            });
            return upsertMonthlyLock(tx, {
              companyId,
              period,
              closingDay: company.closingDay,
              lockedByHostId: session.actor_id,
            });
          },
          { managementDb, expectedCompanyGenerationId },
        );
      }
      await runCompanyDbWriteTransaction(
        companyDb,
        companyId,
        (tx) => deleteMonthlyLock(tx, { period }),
        { managementDb, expectedCompanyGenerationId },
      );
      return null;
    },
    { releaseFailureEvent: 'monthly_lock_write_lease_release_failed' },
  );
};
