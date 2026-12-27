const pad2 = (value: number): string => String(value).padStart(2, '0');

const MAX_CLOCK_MINUTES = 23 * 60 + 59;

type ClockTimeParseOptions = {
  trim?: boolean;
};

export const minutesFromClockTime = (
  value: unknown,
  { trim = true }: ClockTimeParseOptions = {},
): number | null => {
  const text = trim ? String(value || '').trim() : String(value || '');
  if (!/^[0-9]{2}:[0-9]{2}$/.test(text)) return null;
  const [hours, minutes] = text.split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
};

export const clockTimeFromMinutes = (minutes: number): string => {
  if (
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > MAX_CLOCK_MINUTES
  ) {
    throw new RangeError('clock minutes must be an integer from 0 to 1439');
  }
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
};
