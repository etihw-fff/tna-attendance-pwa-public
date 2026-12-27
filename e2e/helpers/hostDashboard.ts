import {
  attendanceRecordSchema,
  companyPolicySchema,
  monthlyLockSchema,
  monthlyPeriodRangeSchema,
  userSchema,
} from '../../src/client/api/schemas';
import type {
  HostDashboard,
  NormalizedAttendanceRecord,
  NormalizedCompanyPolicy,
  NormalizedMonthlyLock,
  NormalizedUser,
} from '../../src/client/api/types';
import { getPeriodRangeWithLocks, isValidPeriod } from '../../src/utils/period';

export type CompanyPolicyFixture = NormalizedCompanyPolicy;
export type HostDashboardFixtureUser = NormalizedUser;
export type HostDashboardFixtureRecord = NormalizedAttendanceRecord;
export type HostDashboardFixtureLock = NormalizedMonthlyLock;

type HostDashboardResponseOptions = {
  period: string;
  currentPeriod?: string;
  users?: HostDashboardFixtureUser[];
  historicalUsers?: HostDashboardFixtureUser[];
  companyOverrides?: Partial<CompanyPolicyFixture>;
  records?: HostDashboardFixtureRecord[];
  lock?: HostDashboardFixtureLock | null;
};

const defaultHostDashboardCompany: CompanyPolicyFixture = {
  id: 'company-1',
  name: 'Test Company',
  planCode: 'small',
  planLabel: 'user数10人以下',
  userLimit: 10,
  closingDayEnabled: false,
  closingDay: null,
  timeRoundingEnabled: false,
  timeRoundingMinutes: 1,
  breakInputMode: 'manual',
  breakPresetMinutes: [0, 60],
  overtimeFeatureEnabled: false,
  overtimeEnabled: false,
  overtimeStartTime: '18:00',
  overtimePolicies: [],
};

export const createCompanyPolicyFixture = (
  overrides: Partial<CompanyPolicyFixture> = {},
): NormalizedCompanyPolicy =>
  companyPolicySchema.parse({
    ...defaultHostDashboardCompany,
    ...overrides,
  });

export const readHostDashboardRequest = (
  requestUrl: string,
  expectedCompanyId = defaultHostDashboardCompany.id,
): { period: string } => {
  const url = new URL(requestUrl);
  const companyId = url.searchParams.get('companyId');
  const period = url.searchParams.get('period');
  if (companyId !== expectedCompanyId) {
    throw new Error(
      `Expected Host dashboard companyId ${expectedCompanyId}, received ${companyId ?? 'missing'}`,
    );
  }
  if (!period || !isValidPeriod(period)) {
    throw new Error(
      'Expected Host dashboard request with a valid YYYY-MM period',
    );
  }
  return { period };
};

const createHostDashboardPeriodRange = ({
  period,
  company,
  lock,
}: {
  period: string;
  company: NormalizedCompanyPolicy;
  lock: NormalizedMonthlyLock | null;
}) => {
  const calculatedRange = getPeriodRangeWithLocks(
    period,
    company.closingDay,
    lock === null ? [] : [lock],
  );
  return monthlyPeriodRangeSchema.parse({
    companyId: company.id,
    period: calculatedRange.period,
    start: calculatedRange.start,
    endInclusive: calculatedRange.endInclusive,
    endExclusive: calculatedRange.endExclusive,
  });
};

export const createHostDashboardResponse = ({
  period,
  currentPeriod = period,
  users = [],
  historicalUsers = users,
  companyOverrides = {},
  records = [],
  lock = null,
}: HostDashboardResponseOptions): HostDashboard & { ok: true } => {
  const company = createCompanyPolicyFixture(companyOverrides);
  const parsedLock = lock === null ? null : monthlyLockSchema.parse(lock);
  return {
    ok: true,
    users: users.map((user) => userSchema.parse(user)),
    historicalUsers: historicalUsers.map((user) => userSchema.parse(user)),
    company,
    records: records.map((record) => attendanceRecordSchema.parse(record)),
    lock: parsedLock,
    periodRange: createHostDashboardPeriodRange({
      period,
      company,
      lock: parsedLock,
    }),
    currentPeriod,
  };
};
