import {
  calcOvertimeWorkMinutes,
  calcRegularWorkMinutes,
  calcWorkMinutes,
  isRecordIncomplete,
} from './attendance';
import type { AttendanceRecordLike } from './attendance';
import { formatDurationHM } from './dateTime';
import {
  formatOvertimeRuleLabelForDate,
  shouldShowHistoricalOvertimeForRecords,
} from './overtimeSettings';
import type {
  OvertimePolicyLike,
  OvertimeSettingsLike,
} from './overtimeSettings';

type CsvCell = string | number | null | undefined;
export type CsvRows = CsvCell[][];

export type AttendanceSummaryExportItem = {
  user: {
    id: string;
    displayName: string;
    isActive: boolean;
  };
  days: number;
  hours: string;
  regularHours: string;
  overtimeHours: string;
  incompleteCount: number;
};

type SummaryExportOptions = {
  showOvertimeColumns?: boolean;
};

type UserRecordExportOptions = {
  overtimePolicies?: OvertimePolicyLike[];
  overtimePolicyFallback?: OvertimeSettingsLike;
};

export const buildSummaryExportRows = (
  summary: AttendanceSummaryExportItem[] = [],
  { showOvertimeColumns = false }: SummaryExportOptions = {},
): CsvRows => {
  const headers = showOvertimeColumns
    ? [
        'user名',
        '出勤日数',
        '総労働時間',
        '通常労働時間',
        '残業時間',
        '未完了件数',
      ]
    : ['user名', '出勤日数', '総労働時間', '未完了件数'];
  headers.push('識別ID', '利用状態');
  return [
    headers,
    ...summary.map((item) => {
      const row: CsvCell[] = [item.user.displayName, item.days, item.hours];
      if (showOvertimeColumns) row.push(item.regularHours, item.overtimeHours);
      row.push(item.incompleteCount);
      row.push(item.user.id);
      row.push(item.user.isActive ? '利用中' : '停止済み');
      return row;
    }),
  ];
};

export const buildUserRecordExportRows = (
  user: { id: string; displayName?: string | null; isActive: boolean },
  userRecords: AttendanceRecordLike[] = [],
  {
    overtimePolicies = [],
    overtimePolicyFallback = {},
  }: UserRecordExportOptions = {},
): CsvRows => {
  const showOvertimeColumns = shouldShowHistoricalOvertimeForRecords(
    userRecords,
    overtimePolicies,
    overtimePolicyFallback,
  );
  const headers = showOvertimeColumns
    ? [
        'user名',
        '日付',
        '出勤',
        '退勤',
        '休憩分',
        '総労働時間',
        '通常労働時間',
        '残業時間',
        '残業ルール',
        '状態',
      ]
    : ['user名', '日付', '出勤', '退勤', '休憩分', '労働時間', '状態'];
  headers.push('識別ID', '利用状態');
  return [
    headers,
    ...userRecords.map((record) => {
      const incomplete = isRecordIncomplete(record);
      const row: CsvCell[] = [
        user?.displayName || '利用停止user',
        record.date,
        record.clockIn,
        record.clockOut || '未入力',
        record.breakMinutes,
        incomplete ? '未確定' : formatDurationHM(calcWorkMinutes(record)),
      ];
      if (showOvertimeColumns) {
        row.push(
          incomplete
            ? '未確定'
            : formatDurationHM(calcRegularWorkMinutes(record)),
          incomplete
            ? '未確定'
            : formatDurationHM(calcOvertimeWorkMinutes(record)),
          formatOvertimeRuleLabelForDate(
            overtimePolicies,
            record.date,
            overtimePolicyFallback,
          ),
        );
      }
      row.push(incomplete ? '未完了' : '完了');
      row.push(user.id);
      row.push(user.isActive ? '利用中' : '停止済み');
      return row;
    }),
  ];
};
