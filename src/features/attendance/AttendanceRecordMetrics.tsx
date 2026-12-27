import {
  calcOvertimeWorkMinutes,
  calcRegularWorkMinutes,
  calcWorkMinutes,
  isRecordIncomplete,
} from '../../utils/attendance';
import type { AttendanceRecordLike } from '../../utils/attendance';
import { formatDurationHM } from '../../utils/dateTime';
import {
  formatOvertimeRuleLabelForDate,
  shouldShowOvertimeForRecord,
} from '../../utils/overtimeSettings';
import type {
  OvertimePolicyLike,
  OvertimeSettingsLike,
} from '../../utils/overtimeSettings';
import { labelTone, metaTone, numberTone } from '../../constants';

export type AttendanceRecordMetricsProps = {
  record: AttendanceRecordLike;
  overtimePolicies?: OvertimePolicyLike[];
  overtimePolicyFallback?: OvertimeSettingsLike;
  variant?: 'user' | 'host';
  surface?: 'default' | 'flat';
};

const readMetrics = (
  record: AttendanceRecordLike,
  overtimePolicies: OvertimePolicyLike[],
  overtimePolicyFallback: OvertimeSettingsLike,
) => {
  const incomplete = isRecordIncomplete(record);
  const showOvertime = shouldShowOvertimeForRecord(
    record,
    overtimePolicies,
    overtimePolicyFallback,
  );
  return {
    incomplete,
    showOvertime,
    total: incomplete ? '未確定' : formatDurationHM(calcWorkMinutes(record)),
    regular: incomplete ? '' : formatDurationHM(calcRegularWorkMinutes(record)),
    overtime: incomplete
      ? ''
      : formatDurationHM(calcOvertimeWorkMinutes(record)),
    rule:
      incomplete || !showOvertime
        ? ''
        : formatOvertimeRuleLabelForDate(
            overtimePolicies,
            record.date,
            overtimePolicyFallback,
          ),
  };
};

export function AttendanceRecordMetrics({
  record,
  overtimePolicies = [],
  overtimePolicyFallback = {},
  variant = 'user',
  surface = 'default',
}: AttendanceRecordMetricsProps) {
  const metrics = readMetrics(record, overtimePolicies, overtimePolicyFallback);

  if (variant === 'host') {
    return (
      <div data-tna-host-record-metrics className="mt-2 space-y-1">
        <div className="flex items-baseline justify-between gap-x-3">
          <p className={`text-[1.0625rem] leading-tight ${numberTone}`}>
            {metrics.total}
          </p>
          <p className="shrink-0 text-[0.6875rem] leading-[1.5] text-white/50">
            休憩 {record.breakMinutes}分
          </p>
        </div>
        {metrics.showOvertime && !metrics.incomplete ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[0.6875rem] leading-[1.5] text-white/50">
            <span>
              通常 {metrics.regular} / 残業 {metrics.overtime}
            </span>
            <span>残業ルール {metrics.rule}</span>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={
        surface === 'flat' ? 'mt-3 pt-2' : 'mt-3 border-t border-white/10 pt-3'
      }
    >
      <div className="flex items-center justify-between">
        <p className={labelTone}>労働時間</p>
        <p className={`text-[0.9375rem] leading-none ${numberTone}`}>
          {metrics.total}
        </p>
      </div>
      {metrics.showOvertime && !metrics.incomplete ? (
        <div className={`mt-2 space-y-1 ${metaTone}`}>
          <div className="flex items-center justify-between">
            <span>通常 {metrics.regular}</span>
            <span>残業 {metrics.overtime}</span>
          </div>
          <p>残業ルール {metrics.rule}</p>
        </div>
      ) : null}
    </div>
  );
}
