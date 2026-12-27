import type {
  AttendanceRecordWire,
  AuthSessionResponseWire,
  CompanyPolicyWire,
  HostSessionWire,
  MonthlyLockWire,
  MonthlyPeriodRangeWire,
  OvertimePolicyWire,
  SessionPayloadWire,
  UserWire,
} from './schemas';

export type ApiObject = Record<string, unknown> & { ok: boolean };

export type NormalizedUser = UserWire;
export type NormalizedAttendanceRecord = AttendanceRecordWire;
export type NormalizedOvertimePolicy = OvertimePolicyWire;
export type NormalizedCompanyPolicy = CompanyPolicyWire;
type NormalizedMonthlyPeriodRange = MonthlyPeriodRangeWire;
export type NormalizedMonthlyLock = MonthlyLockWire;
export type HostSession = HostSessionWire;
export type SessionPayload = SessionPayloadWire;
export type AppSession = SessionPayload;
export type AuthSessionResponse = AuthSessionResponseWire;

export type HostDashboard = {
  users: NormalizedUser[];
  historicalUsers: NormalizedUser[];
  company: NormalizedCompanyPolicy;
  records: NormalizedAttendanceRecord[];
  lock: NormalizedMonthlyLock | null;
  periodRange: NormalizedMonthlyPeriodRange;
  currentPeriod: string;
};

export type MonthlyLockState = {
  lock: NormalizedMonthlyLock | null;
};
