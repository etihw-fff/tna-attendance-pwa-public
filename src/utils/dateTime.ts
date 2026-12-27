import { minutesFromClockTime } from './clockTime';
import { businessDateISO, businessDateTimeParts } from './japanTime';
import type { BusinessDateTimeParts } from './japanTime';

const pad2 = (value: number): string => String(value).padStart(2, '0');
const MAX_CLOCK_MINUTES = 23 * 60 + 59;

export type ClockRecordLike = {
  date: string;
  clockIn?: string | null;
  clockOut?: string | null;
};

export const todayISO = (): string => businessDateISO();

export const yenDate = (iso: string | null | undefined): string =>
  iso?.replaceAll('-', '/') ?? '';

export const isValidISOCalendarDate = (value: unknown): boolean => {
  const text = String(value || '');
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/u.exec(text);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day <= daysInMonth[month - 1];
};

const minutesFromTime = (value: string | null | undefined): number | null =>
  minutesFromClockTime(value, { trim: false });

export const timeDiffMinutes = (
  start: string | null | undefined,
  end: string | null | undefined,
): number => {
  const startMinutes = minutesFromTime(start);
  const endMinutes = minutesFromTime(end);
  if (startMinutes === null || endMinutes === null) return 0;
  return Math.max(0, endMinutes - startMinutes);
};

export const hasFutureClockTime = (
  record: ClockRecordLike,
  nowParts: Pick<BusinessDateTimeParts, 'date' | 'minutes'>,
): boolean => {
  if (record.date !== nowParts.date) return false;
  const limit = nowParts.minutes;
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_CLOCK_MINUTES) {
    throw new RangeError(
      'business time minutes must be an integer from 0 to 1439',
    );
  }
  const start = minutesFromTime(record.clockIn);
  if (start !== null && start > limit) return true;
  const end = minutesFromTime(record.clockOut);
  return end !== null && end > limit;
};

export const currentLocalDateTimeParts = (): BusinessDateTimeParts =>
  businessDateTimeParts();

export const formatDurationHM = (minutes: number): string => {
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new RangeError('duration minutes must be a non-negative integer');
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hours}h`;
  return `${hours}h${pad2(mins)}m`;
};
