import { ApiError } from './http';
import {
  getCurrentPeriodWithLocks,
  getPeriodRangeWithLocks,
  isValidPeriod,
} from '../utils/period';
import {
  readNullableDbString,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import type { DbExecutor } from './db/types';

const DAY_MS = 24 * 60 * 60 * 1000;

export type MonthlyPeriodRange = {
  companyId: string;
  period: string;
  start: string;
  endInclusive: string;
  endExclusive: string;
};

export type MonthlyLock = MonthlyPeriodRange & {
  lockedByHostId: string | null;
  lockedAt: number;
};

const previousDateISO = (iso: string): string =>
  new Date(Date.parse(`${iso}T00:00:00.000Z`) - DAY_MS)
    .toISOString()
    .slice(0, 10);

const serializeMonthlyLock = (
  row: Record<string, unknown>,
  companyId: string,
): MonthlyLock => {
  const period = readRequiredDbNonEmptyString(row.month, 'monthly_locks.month');
  const start = readRequiredDbNonEmptyString(
    row.start_date,
    'monthly_locks.start_date',
  );
  const endExclusive = readRequiredDbNonEmptyString(
    row.end_exclusive,
    'monthly_locks.end_exclusive',
  );
  return {
    companyId,
    period,
    start,
    endInclusive: previousDateISO(endExclusive),
    endExclusive,
    lockedByHostId: readNullableDbString(
      row.locked_by_host_id,
      'monthly_locks.locked_by_host_id',
    ),
    lockedAt: readRequiredDbInteger(row.locked_at, 'monthly_locks.locked_at'),
  };
};

const assertMonthlyLockPeriodNotFuture = (
  period: string,
  closingDay: number | null = null,
  {
    today = null,
    locks = [],
  }: { today?: string | null; locks?: readonly MonthlyLock[] } = {},
): string => {
  if (!isValidPeriod(period))
    throw new ApiError(
      400,
      'periodはYYYY-MM形式で指定してください',
      'invalid_period',
    );
  const currentPeriod = getCurrentPeriodWithLocks(closingDay, locks, today);
  if (period > currentPeriod)
    throw new ApiError(
      400,
      '未来の月は締めることができません',
      'future_period_not_allowed',
    );
  return period;
};

export const readMonthlyLock = async (
  db: DbExecutor,
  { companyId, period }: { companyId: string; period: string },
): Promise<MonthlyLock | null> => {
  if (!isValidPeriod(period))
    throw new ApiError(
      400,
      'periodはYYYY-MM形式で指定してください',
      'invalid_period',
    );
  const result = await db.execute({
    sql: 'SELECT month, start_date, end_exclusive, locked_by_host_id, locked_at FROM monthly_locks WHERE month = ? LIMIT 1',
    args: [period],
  });
  const row = result.rows[0];
  return row ? serializeMonthlyLock(row, companyId) : null;
};

export const readMonthlyRangeForPeriod = async (
  db: DbExecutor,
  {
    companyId,
    period,
    closingDay = null,
  }: { companyId: string; period: string; closingDay?: number | null },
): Promise<MonthlyPeriodRange> => {
  const lock = await readMonthlyLock(db, { companyId, period });
  if (lock) {
    return {
      companyId: lock.companyId,
      period: lock.period,
      start: lock.start,
      endInclusive: lock.endInclusive,
      endExclusive: lock.endExclusive,
    };
  }
  const locks = await readMonthlyLocks(db, { companyId });
  const range = getPeriodRangeWithLocks(period, closingDay, locks);
  return {
    companyId,
    period,
    start: range.start,
    endInclusive: range.endInclusive,
    endExclusive: range.endExclusive,
  };
};

export const assertDateUnlocked = async (
  db: DbExecutor,
  { date }: { date: string },
): Promise<void> => {
  const result = await db.execute({
    sql: `SELECT 1 AS locked
          FROM monthly_locks
          WHERE start_date <= ? AND ? < end_exclusive
          LIMIT 1`,
    args: [date, date],
  });
  if (result.rows[0])
    throw new ApiError(
      423,
      'この締め期間はロックされています',
      'period_locked',
    );
};

export const upsertMonthlyLock = async (
  db: DbExecutor,
  {
    companyId,
    period,
    closingDay,
    lockedByHostId,
  }: {
    companyId: string;
    period: string;
    closingDay: number | null;
    lockedByHostId: string | null;
  },
): Promise<MonthlyLock> => {
  if (!isValidPeriod(period))
    throw new ApiError(
      400,
      'periodはYYYY-MM形式で指定してください',
      'invalid_period',
    );
  const now = Date.now();
  const locks = await readMonthlyLocks(db, { companyId });
  assertMonthlyLockPeriodNotFuture(period, closingDay, { locks });
  const range = getPeriodRangeWithLocks(period, closingDay, locks);
  await db.execute({
    sql: `INSERT INTO monthly_locks (month, start_date, end_exclusive, locked_by_host_id, locked_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(month) DO NOTHING`,
    args: [period, range.start, range.endExclusive, lockedByHostId, now],
  });
  const lock = await readMonthlyLock(db, { companyId, period });
  if (!lock)
    throw new ApiError(
      500,
      '締め状態を確認できませんでした',
      'monthly_lock_write_failed',
    );
  return lock;
};

export const readMonthlyLocks = async (
  db: DbExecutor,
  { companyId }: { companyId: string },
): Promise<MonthlyLock[]> => {
  const result = await db.execute({
    sql: `SELECT month, start_date, end_exclusive, locked_by_host_id, locked_at
          FROM monthly_locks
          ORDER BY month DESC`,
    args: [],
  });
  return result.rows.map((row) => serializeMonthlyLock(row, companyId));
};

export const deleteMonthlyLock = async (
  db: DbExecutor,
  { period }: { period: string },
): Promise<void> => {
  if (!isValidPeriod(period))
    throw new ApiError(
      400,
      'periodはYYYY-MM形式で指定してください',
      'invalid_period',
    );
  await db.execute({
    sql: 'DELETE FROM monthly_locks WHERE month = ?',
    args: [period],
  });
};
