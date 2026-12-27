import { hostIncompleteBadgeClass } from '../../../components/layoutClassNames';
import {
  formatRecordClockRange,
  isRecordIncomplete,
} from '../../../utils/attendance';
import type { AttendanceRecordLike } from '../../../utils/attendance';
import { yenDate } from '../../../utils/dateTime';
import type {
  OvertimePolicyLike,
  OvertimeSettingsLike,
} from '../../../utils/overtimeSettings';
import { AttendanceRecordMetrics } from '../../attendance/AttendanceRecordMetrics';

export type HostAttendanceRecordCardProps = {
  record: AttendanceRecordLike;
  overtimePolicies?: OvertimePolicyLike[];
  overtimePolicyFallback?: OvertimeSettingsLike;
};

export function HostAttendanceRecordCard({
  record,
  overtimePolicies = [],
  overtimePolicyFallback = {},
}: HostAttendanceRecordCardProps) {
  const recordIncomplete = isRecordIncomplete(record);

  return (
    <div
      data-tna-host-attendance-record-card
      data-tna-record-incomplete={recordIncomplete ? 'true' : undefined}
      className="w-full rounded-[1.25rem] bg-white/[0.055] px-3 py-2.5"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="shrink-0 text-[0.8125rem] leading-[1.4] font-semibold tracking-[0.015em]">
          {yenDate(record.date)}
        </p>
        <p className="text-[0.875rem] leading-[1.3] font-medium text-white/85 tabular-nums">
          {formatRecordClockRange(record)}
        </p>
        {recordIncomplete ? (
          <span className={hostIncompleteBadgeClass}>未完了</span>
        ) : null}
      </div>
      <AttendanceRecordMetrics
        record={record}
        overtimePolicies={overtimePolicies}
        overtimePolicyFallback={overtimePolicyFallback}
        variant="host"
      />
    </div>
  );
}
