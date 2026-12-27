import { clockTimeFromMinutes, minutesFromClockTime } from './clockTime';

export const DEFAULT_OVERTIME_START_TIME = '22:00';

export const OVERTIME_RECONCILIATION_STATUSES = [
  'scheduled',
  'pending',
  'processing',
  'completed',
  'failed',
] as const;

export type OvertimeSettingsLike = {
  overtimeFeatureEnabled?: unknown;
  overtimeEnabled?: unknown;
  overtimeStartTime?: unknown;
};

export type OvertimePolicyLike = OvertimeSettingsLike & {
  effectiveFrom?: unknown;
};

export type OvertimeRecordLike = {
  date?: string | null;
  clockIn?: unknown;
  clockOut?: unknown;
  breakMinutes?: unknown;
  overtimeWorkMinutes?: unknown;
};

export type WorkMinuteBreakdown = {
  totalWorkMinutes: number;
  regularWorkMinutes: number;
  overtimeWorkMinutes: number;
};

export const normalizeOvertimeEnabled = (value: unknown): boolean => {
  if (value === undefined || value === false || value === 0) return false;
  if (value === true || value === 1) return true;
  throw new TypeError('overtimeEnabled must be a boolean or 0/1');
};

export const normalizeOvertimeStartTime = (value: unknown): string => {
  if (value === undefined) return DEFAULT_OVERTIME_START_TIME;
  const minutes = minutesFromClockTime(value);
  if (minutes === null) {
    throw new RangeError('overtimeStartTime must be a valid clock time');
  }
  return clockTimeFromMinutes(minutes);
};

export const validateOvertimeStartTime = (value: unknown): string =>
  minutesFromClockTime(value) === null
    ? '残業開始時刻を正しく入力してください'
    : '';

const getOvertimeSettings = (settings: OvertimeSettingsLike = {}) => ({
  overtimeEnabled: normalizeOvertimeEnabled(settings.overtimeEnabled),
  overtimeStartTime: normalizeOvertimeStartTime(settings.overtimeStartTime),
});

const isOvertimeFeatureDisabled = (
  settings: OvertimeSettingsLike = {},
): boolean =>
  settings.overtimeFeatureEnabled !== undefined &&
  !normalizeOvertimeEnabled(settings.overtimeFeatureEnabled);

export const selectOvertimePolicyForDate = <T extends OvertimePolicyLike>(
  policies: readonly T[] = [],
  date: unknown,
): T | null => {
  const attendanceDate = String(date || '').trim();
  const sortedPolicies = [...policies]
    .filter((policy) => policy?.effectiveFrom)
    .sort((left, right) =>
      String(left.effectiveFrom).localeCompare(String(right.effectiveFrom)),
    );
  let matched: T | null = null;
  for (const policy of sortedPolicies) {
    const effectiveFrom = String(policy.effectiveFrom || '');
    if (attendanceDate && effectiveFrom <= attendanceDate) matched = policy;
  }
  return matched || sortedPolicies[0] || null;
};

const resolveOvertimePolicyForDate = (
  policies: OvertimePolicyLike[] = [],
  date: unknown,
  fallback: OvertimeSettingsLike = {},
) => {
  const source = selectOvertimePolicyForDate(policies, date) || fallback;
  return {
    overtimeEnabled: normalizeOvertimeEnabled(source.overtimeEnabled),
    overtimeStartTime: normalizeOvertimeStartTime(source.overtimeStartTime),
  };
};

const getSavedOvertimeWorkMinutes = (
  record: OvertimeRecordLike | null | undefined,
): number => {
  const value = Number(record?.overtimeWorkMinutes ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

export const shouldShowOvertimeForRecord = (
  record: OvertimeRecordLike | null | undefined,
  policies: OvertimePolicyLike[] = [],
  fallback: OvertimeSettingsLike = {},
): boolean => {
  if (!record?.date) return false;
  if (isOvertimeFeatureDisabled(fallback)) return false;
  if (getSavedOvertimeWorkMinutes(record) > 0) return true;
  return resolveOvertimePolicyForDate(policies, record.date, fallback)
    .overtimeEnabled;
};

export const shouldShowHistoricalOvertimeForRecords = (
  records: OvertimeRecordLike[] = [],
  policies: OvertimePolicyLike[] = [],
  fallback: OvertimeSettingsLike = {},
): boolean =>
  (Array.isArray(records) ? records : []).some((record) =>
    shouldShowOvertimeForRecord(record, policies, fallback),
  );

export const formatOvertimeRuleLabelForDate = (
  policies: OvertimePolicyLike[] = [],
  date: unknown,
  fallback: OvertimeSettingsLike = {},
): string => {
  if (isOvertimeFeatureDisabled(fallback)) return 'なし';
  const policy = resolveOvertimePolicyForDate(policies, date, {
    overtimeEnabled: fallback.overtimeEnabled,
    overtimeStartTime: fallback.overtimeStartTime,
  });
  if (!policy.overtimeEnabled) return 'なし';
  return `${policy.overtimeStartTime}以降`;
};

export const calculateWorkMinuteBreakdown = (
  record: OvertimeRecordLike = {},
  settings: OvertimeSettingsLike = {},
): WorkMinuteBreakdown => {
  const start = minutesFromClockTime(record.clockIn);
  const end = minutesFromClockTime(record.clockOut);
  const breakMinutes = Math.max(0, Number(record.breakMinutes ?? 0) || 0);

  if (start === null || end === null || end <= start) {
    return {
      totalWorkMinutes: 0,
      regularWorkMinutes: 0,
      overtimeWorkMinutes: 0,
    };
  }

  const grossMinutes = Math.max(0, end - start);
  const totalWorkMinutes = Math.max(0, grossMinutes - breakMinutes);
  const overtime = getOvertimeSettings(settings);
  if (!overtime.overtimeEnabled) {
    return {
      totalWorkMinutes,
      regularWorkMinutes: totalWorkMinutes,
      overtimeWorkMinutes: 0,
    };
  }

  const overtimeStart = minutesFromClockTime(overtime.overtimeStartTime, {
    trim: false,
  });
  if (overtimeStart === null) {
    throw new Error(
      'Overtime settings invariant violation: overtimeStartTime must be valid',
    );
  }
  const regularGrossMinutes = Math.max(0, Math.min(end, overtimeStart) - start);
  const overtimeGrossMinutes = Math.max(
    0,
    end - Math.max(start, overtimeStart),
  );

  const regularBreakMinutes = Math.min(breakMinutes, regularGrossMinutes);
  const overtimeBreakMinutes = Math.max(0, breakMinutes - regularBreakMinutes);
  const regularWorkMinutes = Math.max(
    0,
    regularGrossMinutes - regularBreakMinutes,
  );
  const overtimeWorkMinutes = Math.max(
    0,
    overtimeGrossMinutes - overtimeBreakMinutes,
  );

  return {
    totalWorkMinutes,
    regularWorkMinutes,
    overtimeWorkMinutes,
  };
};
