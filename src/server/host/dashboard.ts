import { getEnsuredCompanyDb } from '../db/company';
import { getManagementDb } from '../db/management';
import { ApiError } from '../http';
import type { ApiRequest } from '../http';
import { serializeAttendanceRecord } from '../attendance';
import type { SerializedAttendanceRecord } from '../attendance';
import { readCompanyPolicy, serializeCompanyPolicy } from '../companyPolicy';
import type { SerializedCompanyPolicy } from '../companyPolicy';
import { readMonthlyLocks } from '../monthlyLocks';
import type { MonthlyLock, MonthlyPeriodRange } from '../monthlyLocks';
import { requireHostSession } from '../security/auth';
import { assertSessionSnapshotCurrent } from '../security/sessionSnapshot';
import {
  getCurrentPeriodWithLocks,
  getPeriodRangeWithLocks,
  isValidPeriod,
} from '../../utils/period';
import { readHostUsers } from './users';
import type { HostUser } from './users';
import type { DbExecutor } from '../db/types';

const readPeriodRecords = async (
  db: DbExecutor,
  range: MonthlyPeriodRange,
): Promise<SerializedAttendanceRecord[]> => {
  const result = await db.execute({
    sql: `SELECT id, user_id, date, clock_in, clock_out, break_minutes, overtime_work_minutes, created_at, updated_at
          FROM attendance_records
          WHERE date >= ? AND date < ?
          ORDER BY date ASC, user_id ASC`,
    args: [range.start, range.endExclusive],
  });
  return result.rows.map((row) =>
    serializeAttendanceRecord(row, range.companyId),
  );
};

type HostDashboardResult = {
  ok: true;
  users: HostUser[];
  historicalUsers: HostUser[];
  company: SerializedCompanyPolicy;
  records: SerializedAttendanceRecord[];
  lock: MonthlyLock | null;
  periodRange: MonthlyPeriodRange;
  currentPeriod: string;
};

export const readHostDashboard = async (
  req: ApiRequest,
  { companyId, period }: { companyId: string; period: string },
): Promise<HostDashboardResult> => {
  if (!companyId)
    throw new ApiError(400, 'companyIdが必要です', 'company_id_required');
  if (!isValidPeriod(period))
    throw new ApiError(
      400,
      'periodはYYYY-MM形式で指定してください',
      'invalid_period',
    );
  const managementDb = getManagementDb();
  const session = await requireHostSession(managementDb, req, { companyId });
  const company = await readCompanyPolicy(managementDb, companyId);
  const [historicalUsers, companyDb] = await Promise.all([
    readHostUsers(managementDb, companyId),
    getEnsuredCompanyDb(companyId, {
      expectedCompanyGenerationId: session.company_generation_id,
    }),
  ]);
  const users = historicalUsers.filter((user) => user.isActive);
  const locks = await readMonthlyLocks(companyDb, { companyId });
  const calculatedRange = getPeriodRangeWithLocks(
    period,
    company.closingDay,
    locks,
  );
  const periodRange: MonthlyPeriodRange = {
    companyId,
    period: calculatedRange.period,
    start: calculatedRange.start,
    endInclusive: calculatedRange.endInclusive,
    endExclusive: calculatedRange.endExclusive,
  };
  const records = await readPeriodRecords(companyDb, periodRange);
  const lock = locks.find((candidate) => candidate.period === period) || null;
  const currentPeriod = getCurrentPeriodWithLocks(company.closingDay, locks);
  await assertSessionSnapshotCurrent(managementDb, session);
  return {
    ok: true,
    users,
    historicalUsers,
    company: serializeCompanyPolicy(company),
    records,
    lock,
    periodRange,
    currentPeriod,
  };
};
