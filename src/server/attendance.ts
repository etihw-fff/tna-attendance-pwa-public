import { ApiError } from './http';
import { calculateWorkMinuteBreakdown } from '../utils/overtimeSettings';
import type {
  OvertimeRecordLike,
  OvertimeSettingsLike,
  WorkMinuteBreakdown,
} from '../utils/overtimeSettings';
import { minutesFromClockTime } from '../utils/clockTime';
import { validateAttendanceBusinessFields } from '../utils/attendanceValidation';
import { businessDateISO, businessDateTimeParts } from '../utils/japanTime';
import type { BusinessDateTimeParts } from '../utils/japanTime';
import {
  readNullableDbString,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import type { DbExecutor } from './db/types';

export type AttendanceRecordInput = {
  companyId: string;
  userId: string;
  date: string;
  clockIn: string;
  clockOut: string;
  breakMinutes: number;
};

export type AttendanceRecordRow = Record<string, unknown> & {
  id?: unknown;
  user_id?: unknown;
  date?: unknown;
  clock_in?: unknown;
  clock_out?: unknown;
  break_minutes?: unknown;
  overtime_work_minutes?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
};

export type SerializedAttendanceRecord = {
  id: string;
  companyId: string;
  userId: string;
  date: string;
  clockIn: string;
  clockOut: string;
  breakMinutes: number;
  workMinutes: number;
  regularWorkMinutes: number;
  overtimeWorkMinutes: number;
  isIncomplete: boolean;
  createdAt: number;
  updatedAt: number;
};

const calculateStoredWorkMinutes = (
  clockIn: string,
  clockOut: string | null,
  breakMinutes: number,
): number => {
  if (!clockOut) return 0;
  const start = minutesFromClockTime(clockIn, { trim: false });
  const end = minutesFromClockTime(clockOut, { trim: false });
  if (start === null || end === null || end <= start) return 0;
  return Math.max(0, end - start - breakMinutes);
};

export const calcWorkMinuteBreakdown = (
  record: OvertimeRecordLike,
  company: OvertimeSettingsLike = {},
): WorkMinuteBreakdown => calculateWorkMinuteBreakdown(record, company);

export const serializeAttendanceRecord = (
  row: AttendanceRecordRow,
  companyId: string,
): SerializedAttendanceRecord => {
  const id = readRequiredDbNonEmptyString(row.id, 'attendance_records.id');
  const userId = readRequiredDbNonEmptyString(
    row.user_id,
    'attendance_records.user_id',
  );
  const date = readRequiredDbNonEmptyString(
    row.date,
    'attendance_records.date',
  );
  const clockIn = readRequiredDbNonEmptyString(
    row.clock_in,
    'attendance_records.clock_in',
  );
  const clockOut = readNullableDbString(
    row.clock_out,
    'attendance_records.clock_out',
  );
  const breakMinutes = readRequiredDbInteger(
    row.break_minutes,
    'attendance_records.break_minutes',
  );
  const overtimeWorkMinutes = readRequiredDbInteger(
    row.overtime_work_minutes,
    'attendance_records.overtime_work_minutes',
  );
  const workMinutes = calculateStoredWorkMinutes(
    clockIn,
    clockOut,
    breakMinutes,
  );
  return {
    id,
    companyId,
    userId,
    date,
    clockIn,
    clockOut: clockOut || '',
    breakMinutes,
    workMinutes,
    regularWorkMinutes: Math.max(0, workMinutes - overtimeWorkMinutes),
    overtimeWorkMinutes,
    isIncomplete: !clockOut,
    createdAt: readRequiredDbInteger(
      row.created_at,
      'attendance_records.created_at',
    ),
    updatedAt: readRequiredDbInteger(
      row.updated_at,
      'attendance_records.updated_at',
    ),
  };
};

export const assertActiveUserInCompany = async (
  managementDb: DbExecutor,
  { companyId, userId }: { companyId: string; userId: string },
): Promise<void> => {
  if (!userId) throw new ApiError(400, 'userIdが必要です', 'user_id_required');
  const result = await managementDb.execute({
    sql: 'SELECT id FROM users WHERE id = ? AND company_id = ? AND is_active = 1 LIMIT 1',
    args: [userId, companyId],
  });
  if (!result.rows[0])
    throw new ApiError(404, 'この会社のuserが見つかりません', 'user_not_found');
};

export const validateRecordPayload = (
  record: AttendanceRecordInput,
  {
    today = businessDateISO(),
    nowParts = businessDateTimeParts(),
    allowFuture = false,
  }: {
    today?: string;
    nowParts?: Pick<BusinessDateTimeParts, 'date' | 'minutes'> | null;
    allowFuture?: boolean;
  } = {},
): string | null => {
  if (!record.companyId) return 'companyIdが必要です';
  if (!record.userId) return 'userIdが必要です';
  return validateAttendanceBusinessFields(record, {
    today,
    nowParts,
    allowFuture,
  });
};
