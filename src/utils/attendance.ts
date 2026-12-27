import {
  currentLocalDateTimeParts,
  timeDiffMinutes,
  todayISO,
} from './dateTime';
import { validateAttendanceBusinessFields } from './attendanceValidation';
import {
  formatPeriodLabel,
  getCurrentPeriod,
  getCurrentPeriodWithLocks,
  getPeriodForDateWithLocks,
  getPeriodRangeWithLocks,
  type PeriodLockLike,
} from './period';
import type { BusinessDateTimeParts } from './japanTime';

export type AttendanceRecordLike = {
  id?: string;
  companyId?: string;
  userId?: string;
  date: string;
  clockIn?: string | null;
  clockOut?: string | null;
  breakMinutes?: number | string | null;
  workMinutes?: number | string | null;
  regularWorkMinutes?: number | string | null;
  overtimeWorkMinutes?: number | string | null;
};

export type AttendanceValidationOptions = {
  nowParts?: Pick<BusinessDateTimeParts, 'date' | 'minutes'> | null;
};

export type MonthlyLockLike = PeriodLockLike;

type LockMapOrList =
  | MonthlyLockLike
  | null
  | Array<MonthlyLockLike | null | undefined>
  | Record<string, MonthlyLockLike | null | undefined>;

export const isRecordIncomplete = (
  record: Pick<AttendanceRecordLike, 'clockOut'> | null | undefined,
): boolean => !record?.clockOut;

export const calcWorkMinutes = (record: AttendanceRecordLike): number => {
  if (isRecordIncomplete(record)) return 0;
  const saved = Number(record.workMinutes);
  if (Number.isFinite(saved) && saved >= 0) return saved;
  const gross = timeDiffMinutes(record.clockIn, record.clockOut);
  const rest = Number(record.breakMinutes || 0);
  return Math.max(0, gross - rest);
};

export const calcRegularWorkMinutes = (
  record: AttendanceRecordLike,
): number => {
  if (isRecordIncomplete(record)) return 0;
  const saved = Number(record.regularWorkMinutes);
  if (Number.isFinite(saved) && saved >= 0) return saved;
  return calcWorkMinutes(record);
};

export const calcOvertimeWorkMinutes = (
  record: AttendanceRecordLike,
): number => {
  if (isRecordIncomplete(record)) return 0;
  const saved = Number(record.overtimeWorkMinutes);
  if (Number.isFinite(saved) && saved >= 0) return saved;
  return 0;
};

export const formatRecordClockRange = (record: AttendanceRecordLike): string =>
  `${record.clockIn || '--:--'} - ${record.clockOut || '未入力'}`;

export const isFutureDate = (
  date: string | null | undefined,
  today = todayISO(),
): boolean => Boolean(date && date > today);

export const validateAttendanceRecord = (
  record: AttendanceRecordLike,
  today = todayISO(),
  options: AttendanceValidationOptions = {},
): string | null => {
  if (!record.date) return '日付を入力してください';
  const nowParts =
    options.nowParts ||
    (today === todayISO() ? currentLocalDateTimeParts() : null);
  return validateAttendanceBusinessFields(record, {
    today,
    nowParts,
    allowFuture: false,
  });
};

const isMonthlyLockLike = (value: unknown): value is MonthlyLockLike =>
  value !== null &&
  typeof value === 'object' &&
  'period' in value &&
  typeof value.period === 'string' &&
  'start' in value &&
  typeof value.start === 'string' &&
  'endExclusive' in value &&
  typeof value.endExclusive === 'string';

const getLockEntries = (
  lockMapOrList: LockMapOrList = {},
): MonthlyLockLike[] => {
  if (Array.isArray(lockMapOrList)) {
    return lockMapOrList.filter((lock): lock is MonthlyLockLike =>
      Boolean(lock),
    );
  }
  if (isMonthlyLockLike(lockMapOrList)) return [lockMapOrList];
  return Object.values(lockMapOrList || {}).filter(
    (lock): lock is MonthlyLockLike => Boolean(lock),
  );
};

export const findLockForDate = (
  date: string,
  lockMapOrList: LockMapOrList = {},
): MonthlyLockLike | null =>
  getLockEntries(lockMapOrList).find(
    (lock) => lock.start <= date && date < lock.endExclusive,
  ) || null;

export const getRecordPeriod = (
  recordOrDate: string | Pick<AttendanceRecordLike, 'date'> | null | undefined,
  closingDay: number | null = null,
  lockMapOrList: LockMapOrList = {},
): string => {
  const date =
    typeof recordOrDate === 'string' ? recordOrDate : recordOrDate?.date || '';
  return getPeriodForDateWithLocks(
    date,
    closingDay,
    getLockEntries(lockMapOrList),
  );
};

export const getAvailableRecordMonths = <
  T extends Pick<AttendanceRecordLike, 'date'>,
>(
  records: T[],
  closingDay: number | null = null,
  fallbackPeriod = getCurrentPeriod(closingDay),
  lockMapOrList: LockMapOrList = {},
): string[] => {
  const periods = [
    ...new Set(
      records
        .map((record) => getRecordPeriod(record, closingDay, lockMapOrList))
        .filter(Boolean),
    ),
  ];
  const locks = getLockEntries(lockMapOrList);
  const effectiveFallbackPeriod = locks.length
    ? getCurrentPeriodWithLocks(closingDay, locks)
    : fallbackPeriod;
  if (effectiveFallbackPeriod && !periods.includes(effectiveFallbackPeriod))
    periods.push(effectiveFallbackPeriod);
  return periods.sort((left, right) => right.localeCompare(left));
};

export const getPeriodRangeForMonth = (
  period: string,
  closingDay: number | null = null,
  lockMapOrList: LockMapOrList = {},
) => getPeriodRangeWithLocks(period, closingDay, getLockEntries(lockMapOrList));

export const getRecordsForMonth = <
  T extends Pick<AttendanceRecordLike, 'date'>,
>(
  records: T[],
  period: string,
  closingDay: number | null = null,
  lockMapOrList: LockMapOrList = {},
): T[] => {
  if (!period) return [];
  const { start, endExclusive } = getPeriodRangeForMonth(
    period,
    closingDay,
    lockMapOrList,
  );
  return records
    .filter((record) => record.date >= start && record.date < endExclusive)
    .sort((left, right) => right.date.localeCompare(left.date));
};

export const getAdjacentMonth = (
  periods: string[],
  current: string,
  direction: 'prev' | 'next',
): string => {
  const index = periods.indexOf(current);
  if (index === -1) return current;
  const nextIndex = direction === 'prev' ? index + 1 : index - 1;
  return periods[nextIndex] || current;
};

export const getInitialHistoryMonth = (
  closingDay: number | null = null,
): string => getCurrentPeriod(closingDay);

export { formatPeriodLabel as formatMonthLabel };
