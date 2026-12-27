import { clockTimeFromMinutes, minutesFromClockTime } from './clockTime';

export const TIME_ROUNDING_MINUTE_OPTIONS = Object.freeze(
  Array.from({ length: 60 }, (_, index) => index + 1),
);

export const isTimeRoundingMinutes = (value: unknown): boolean => {
  const minutes = Number(value);
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= 60;
};

export const normalizeTimeRoundingMinutes = (value: unknown): number => {
  const minutes = Number(value);
  if (!isTimeRoundingMinutes(minutes)) {
    throw new RangeError('timeRoundingMinutes must be an integer from 1 to 60');
  }
  return minutes;
};

export const formatTimeRoundingLabel = (value: unknown): string =>
  `${normalizeTimeRoundingMinutes(value)}分刻み`;

export const roundClockTimeDown = (
  value: unknown,
  roundingMinutes: unknown = 1,
): string => {
  const totalMinutes = minutesFromClockTime(value, { trim: false });
  if (totalMinutes === null) return String(value || '');
  const step = normalizeTimeRoundingMinutes(roundingMinutes);
  return clockTimeFromMinutes(Math.floor(totalMinutes / step) * step);
};

type RecordWithClockTimes = {
  clockIn: unknown;
  clockOut: unknown;
};

export const roundRecordTimesDown = <T extends RecordWithClockTimes>(
  record: T,
  roundingMinutes: unknown = 1,
): T & { clockIn: string; clockOut: string } => ({
  ...record,
  clockIn: roundClockTimeDown(record.clockIn, roundingMinutes),
  clockOut: roundClockTimeDown(record.clockOut, roundingMinutes),
});
