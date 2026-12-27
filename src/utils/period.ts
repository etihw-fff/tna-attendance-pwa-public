import { z } from 'zod';
import { isValidISOCalendarDate } from './dateTime';
import { businessDateISO } from './japanTime';

const pad2 = (value: number): string => String(value).padStart(2, '0');

type YearMonth = {
  year: number;
  month: number;
};

type DateParts = YearMonth & {
  day: number;
};

export type PeriodRange = {
  period: string;
  start: string;
  endInclusive: string;
  endExclusive: string;
  closingDay: number | null;
};

export type PeriodLockLike = {
  period: string;
  start: string;
  endInclusive?: string | null;
  endExclusive: string;
};

const periodTextSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/u)
  .refine((value) => {
    const month = Number(value.slice(5));
    return Number.isInteger(month) && month >= 1 && month <= 12;
  });

const parseMonth = (period: unknown): YearMonth | null => {
  const result = periodTextSchema.safeParse(String(period || ''));
  if (!result.success) return null;
  return {
    year: Number(result.data.slice(0, 4)),
    month: Number(result.data.slice(5)),
  };
};

const parseDate = (iso: unknown): DateParts | null => {
  const text = String(iso || '');
  if (!isValidISOCalendarDate(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  return { year, month, day };
};

const requirePeriod = (period: string): YearMonth => {
  const parsed = parseMonth(period);
  if (!parsed) throw new RangeError('period must use the YYYY-MM format');
  return parsed;
};

const requireDate = (iso: string): DateParts => {
  const parsed = parseDate(iso);
  if (!parsed) throw new RangeError('date must be a valid YYYY-MM-DD value');
  return parsed;
};

export const isClosingDay = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= 30;

export const normalizeClosingDay = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return isClosingDay(num) ? num : null;
};

const requireClosingDay = (value: number | null): number | null => {
  if (value === null) return null;
  if (!isClosingDay(value))
    throw new RangeError('closing day must be null or an integer from 1 to 30');
  return value;
};

const lastDayOfMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const formatPeriod = (year: number, month: number): string =>
  `${year}-${pad2(month)}`;

export const shiftPeriod = (period: string, delta: number): string => {
  const parsed = requirePeriod(period);
  if (!Number.isInteger(delta))
    throw new RangeError('period shift must be an integer number of months');
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1 + delta, 1));
  return formatPeriod(date.getUTCFullYear(), date.getUTCMonth() + 1);
};

const addDaysISO = (iso: string, days: number): string => {
  const parsed = requireDate(iso);
  if (!Number.isInteger(days))
    throw new RangeError('date shift must be an integer number of days');
  const date = new Date(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day + days),
  );
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
};

const closingDateForPeriod = (
  period: string,
  closingDay: number | null,
): string => {
  const parsed = requirePeriod(period);
  const day =
    closingDay === null
      ? lastDayOfMonth(parsed.year, parsed.month)
      : Math.min(closingDay, lastDayOfMonth(parsed.year, parsed.month));
  return `${parsed.year}-${pad2(parsed.month)}-${pad2(day)}`;
};

export const getPeriodRange = (
  period: string,
  closingDayInput: number | null = null,
): PeriodRange => {
  requirePeriod(period);
  const closingDay = requireClosingDay(closingDayInput);

  if (closingDay === null) {
    const nextPeriod = shiftPeriod(period, 1);
    return {
      period,
      start: `${period}-01`,
      endInclusive: addDaysISO(`${nextPeriod}-01`, -1),
      endExclusive: `${nextPeriod}-01`,
      closingDay,
    };
  }

  const previousPeriod = shiftPeriod(period, -1);
  const previousEnd = closingDateForPeriod(previousPeriod, closingDay);
  const endInclusive = closingDateForPeriod(period, closingDay);
  return {
    period,
    start: addDaysISO(previousEnd, 1),
    endInclusive,
    endExclusive: addDaysISO(endInclusive, 1),
    closingDay,
  };
};

const getPeriodForDate = (
  iso: string,
  closingDayInput: number | null = null,
): string => {
  const parsed = parseDate(iso);
  if (!parsed) return '';
  const datePeriod = formatPeriod(parsed.year, parsed.month);
  const closingDay = requireClosingDay(closingDayInput);
  if (closingDay === null) return datePeriod;

  const currentRange = getPeriodRange(datePeriod, closingDay);
  return iso <= currentRange.endInclusive
    ? datePeriod
    : shiftPeriod(datePeriod, 1);
};

export const getCurrentPeriod = (
  closingDayInput: number | null = null,
  todayISOValue: string | null = null,
): string => {
  const today = todayISOValue || businessDateISO();
  return getPeriodForDate(today, closingDayInput);
};

type NormalizedPeriodLock = {
  period: string;
  start: string;
  endInclusive: string;
  endExclusive: string;
};

const normalizePeriodLocks = (
  locks: readonly PeriodLockLike[] = [],
): NormalizedPeriodLock[] =>
  locks
    .map((lock): NormalizedPeriodLock => {
      if (
        !parseMonth(lock.period) ||
        !parseDate(lock.start) ||
        !parseDate(lock.endExclusive) ||
        lock.start >= lock.endExclusive
      ) {
        throw new RangeError('period lock contains an invalid stored range');
      }
      const expectedEndInclusive = addDaysISO(lock.endExclusive, -1);
      const endInclusive = lock.endInclusive ?? expectedEndInclusive;
      if (!parseDate(endInclusive) || endInclusive !== expectedEndInclusive) {
        throw new RangeError(
          'period lock endInclusive must be the day before endExclusive',
        );
      }
      return {
        period: lock.period,
        start: lock.start,
        endInclusive,
        endExclusive: lock.endExclusive,
      };
    })
    .sort((left, right) => left.period.localeCompare(right.period));

const rangeFromLock = (
  lock: NormalizedPeriodLock,
  closingDayInput: number | null,
): PeriodRange => ({
  period: lock.period,
  start: lock.start,
  endInclusive: lock.endInclusive,
  endExclusive: lock.endExclusive,
  closingDay: requireClosingDay(closingDayInput),
});

export const getPeriodRangeWithLocks = (
  period: string,
  closingDayInput: number | null = null,
  lockInput: readonly PeriodLockLike[] = [],
): PeriodRange => {
  const naive = getPeriodRange(period, closingDayInput);
  const locks = normalizePeriodLocks(lockInput);
  const exact = locks.find((lock) => lock.period === period);
  if (exact) return rangeFromLock(exact, closingDayInput);

  const previous = locks.filter((lock) => lock.period < period).at(-1);
  if (previous) {
    let cursorPeriod = shiftPeriod(previous.period, 1);
    let cursorStart = previous.endExclusive;
    while (cursorPeriod <= period) {
      const stored = locks.find((lock) => lock.period === cursorPeriod);
      if (stored) {
        cursorStart = stored.endExclusive;
        cursorPeriod = shiftPeriod(cursorPeriod, 1);
        continue;
      }
      const raw = getPeriodRange(cursorPeriod, closingDayInput);
      const nextPeriod = shiftPeriod(cursorPeriod, 1);
      const nextLock = locks.find((lock) => lock.period === nextPeriod);
      const endExclusive = nextLock?.start || raw.endExclusive;
      if (cursorPeriod === period) {
        return {
          ...raw,
          start: cursorStart,
          endInclusive: addDaysISO(endExclusive, -1),
          endExclusive,
        };
      }
      cursorStart = endExclusive;
      cursorPeriod = nextPeriod;
    }
  }

  const nextLock = locks.find((lock) => lock.period === shiftPeriod(period, 1));
  if (!nextLock) return naive;
  return {
    ...naive,
    endInclusive: addDaysISO(nextLock.start, -1),
    endExclusive: nextLock.start,
  };
};

export const getPeriodForDateWithLocks = (
  iso: string,
  closingDayInput: number | null = null,
  lockInput: readonly PeriodLockLike[] = [],
): string => {
  if (!parseDate(iso)) return '';
  const locks = normalizePeriodLocks(lockInput);
  const containingLock = locks.find(
    (lock) => lock.start <= iso && iso < lock.endExclusive,
  );
  if (containingLock) return containingLock.period;

  const naivePeriod = getPeriodForDate(iso, closingDayInput);
  const candidates = [
    shiftPeriod(naivePeriod, -1),
    naivePeriod,
    shiftPeriod(naivePeriod, 1),
  ].filter((value, index, values) => values.indexOf(value) === index);
  for (const candidate of candidates) {
    const range = getPeriodRangeWithLocks(candidate, closingDayInput, locks);
    if (range.start <= iso && iso < range.endExclusive) return candidate;
  }
  return naivePeriod;
};

export const getCurrentPeriodWithLocks = (
  closingDayInput: number | null = null,
  locks: readonly PeriodLockLike[] = [],
  todayISOValue: string | null = null,
): string =>
  getPeriodForDateWithLocks(
    todayISOValue || businessDateISO(),
    closingDayInput,
    locks,
  );

export const formatPeriodLabel = (period: string): string => {
  requirePeriod(period);
  return period.replace('-', '.');
};

export const formatClosingDayLabel = (
  closingDayInput: number | null = null,
): string => {
  const closingDay = requireClosingDay(closingDayInput);
  return closingDay === null ? '月末締め' : `${closingDay}日締め`;
};

const formatISODateLabel = (iso: string): string => {
  requireDate(iso);
  return iso.replaceAll('-', '/');
};

const formatPeriodRangeLabel = (
  period: string,
  closingDayInput: number | null = null,
): string => {
  const range = getPeriodRange(period, closingDayInput);
  return `${formatISODateLabel(range.start)} - ${formatISODateLabel(range.endInclusive)}`;
};

export const formatPeriodRangeFromLock = (
  lock: PeriodLockLike | null | undefined,
  period: string,
  closingDayInput: number | null = null,
): string => {
  if (!lock) return formatPeriodRangeLabel(period, closingDayInput);
  const endInclusive = lock.endInclusive ?? addDaysISO(lock.endExclusive, -1);
  return `${formatISODateLabel(lock.start)} - ${formatISODateLabel(endInclusive)}`;
};

export const isValidPeriod = (period: unknown): boolean =>
  Boolean(parseMonth(period));
