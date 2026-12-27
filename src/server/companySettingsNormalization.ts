import { ApiError } from './http';
import { normalizeClosingDay } from '../utils/period';
import {
  isTimeRoundingMinutes,
  normalizeTimeRoundingMinutes,
} from '../utils/timeRounding';
import {
  DEFAULT_OVERTIME_START_TIME,
  normalizeOvertimeStartTime,
  validateOvertimeStartTime,
} from '../utils/overtimeSettings';
import { isCompanyPlanCode, type CompanyPlanCode } from '../utils/companyPlans';

export const normalizeStrictCompanyPlanCode = (
  value: unknown,
): CompanyPlanCode => {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'planCodeが不正です', 'invalid_plan_code');
  }
  const code = value.trim().toLowerCase();
  if (!isCompanyPlanCode(code)) {
    throw new ApiError(400, 'planCodeが不正です', 'invalid_plan_code');
  }
  return code;
};

export const normalizeCompanyTimeRoundingMinutes = (
  value: unknown,
  fallback = 1,
): number => {
  if (value === undefined) return normalizeTimeRoundingMinutes(fallback);
  if (typeof value !== 'number' || !isTimeRoundingMinutes(value)) {
    throw new ApiError(
      400,
      '勤怠記録の単位は1〜60分で指定してください',
      'invalid_time_rounding_minutes',
    );
  }
  return value;
};

export const normalizeCompanyClosingDay = (value: unknown): number | null => {
  if (value === undefined || value === null || value === '') return null;
  const day = normalizeClosingDay(value);
  if (day === null) {
    throw new ApiError(
      400,
      '締め日は月末または1〜30日で指定してください',
      'invalid_closing_day',
    );
  }
  return day;
};

export const normalizeCompanySettingEnabled = (
  value: unknown,
  fallback = false,
): 0 | 1 => {
  if (value === undefined) return fallback ? 1 : 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  throw new ApiError(
    400,
    '会社機能の有効/無効指定が不正です',
    'invalid_company_feature_enabled',
  );
};

export const normalizeCompanyOvertimeStartTime = (
  value: unknown,
  { defaultOnMissing = true }: { defaultOnMissing?: boolean } = {},
): string => {
  if (value === undefined) {
    if (defaultOnMissing) return DEFAULT_OVERTIME_START_TIME;
    throw new ApiError(
      400,
      '残業開始時刻を入力してください',
      'overtime_start_time_required',
    );
  }
  if (typeof value !== 'string') {
    throw new ApiError(
      400,
      '残業開始時刻が不正です',
      'invalid_overtime_start_time',
    );
  }
  const raw = value.trim();
  if (!raw)
    throw new ApiError(
      400,
      '残業開始時刻を入力してください',
      'overtime_start_time_required',
    );
  const validationError = validateOvertimeStartTime(raw);
  if (validationError)
    throw new ApiError(400, validationError, 'invalid_overtime_start_time');
  return normalizeOvertimeStartTime(raw);
};
