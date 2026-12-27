import { hasFutureClockTime, isValidISOCalendarDate } from './dateTime';
import { minutesFromClockTime } from './clockTime';
import type { BusinessDateTimeParts } from './japanTime';

export type AttendanceValidationRecord = {
  date: string;
  clockIn?: string | null;
  clockOut?: string | null;
  breakMinutes?: number | string | null;
};

export const validateAttendanceBusinessFields = (
  record: AttendanceValidationRecord,
  {
    today,
    nowParts = null,
    allowFuture = false,
  }: {
    today: string;
    nowParts?: Pick<BusinessDateTimeParts, 'date' | 'minutes'> | null;
    allowFuture?: boolean;
  },
): string | null => {
  if (!isValidISOCalendarDate(record.date))
    return '日付を正しく入力してください';
  if (!allowFuture && record.date > today) return '未来の日付は登録できません';
  if (!allowFuture && nowParts && hasFutureClockTime(record, nowParts))
    return '未来の時刻は登録できません';

  const start = minutesFromClockTime(record.clockIn, { trim: false });
  if (start === null) return '出勤時間を入力してください';

  const breakMinutes = Number(record.breakMinutes);
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0)
    return '休憩時間を正しく入力してください';

  if (!record.clockOut) return null;

  const end = minutesFromClockTime(record.clockOut, { trim: false });
  if (end === null) return '退勤時間を正しく入力してください';
  if (end <= start) return '退勤時間は出勤時間より後にしてください';
  if (breakMinutes >= end - start)
    return '休憩時間が勤務時間以上になっています';

  return null;
};
