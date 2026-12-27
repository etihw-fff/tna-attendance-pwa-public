import { ApiError, hasOwn } from '../http';
import { isUnknownRecord } from '../../utils/unknownRecord';
import { getCompanyPlanFeatureDefaults } from '../../utils/companyPlans';
import { isCompanyStatus } from '../../utils/runtimeContracts';
import type { CompanyStatus } from '../../utils/runtimeContracts';
import {
  normalizeCompanyClosingDay,
  normalizeCompanyOvertimeStartTime,
  normalizeCompanySettingEnabled,
  normalizeCompanyTimeRoundingMinutes,
  normalizeStrictCompanyPlanCode,
} from '../companySettingsNormalization';

export type InputRecord = Record<string, unknown>;

const BILLING_EMAIL_MAX_LENGTH = 254;
const REASON_MAX_LENGTH = 120;
const normalizeBillingEmail = (value: unknown): string =>
  String(value || '')
    .trim()
    .toLowerCase();

const readDatabaseErrorMessage = (error: unknown): string =>
  String(error instanceof Error ? error.message : error || '');

export const isDatabaseConstraintConflict = (error: unknown): boolean =>
  /\bunique constraint failed\b|\bsqlite_constraint_(?:unique|primarykey)\b/i.test(
    readDatabaseErrorMessage(error),
  );

export const toCompanyConstraintConflictError = (error: unknown): ApiError => {
  const message = readDatabaseErrorMessage(error).toLowerCase();
  if (message.includes('billing_email')) {
    return new ApiError(
      409,
      'このメールアドレスは既にTNA会社に紐づいています',
      'billing_email_exists',
    );
  }
  if (message.includes('display_name_key')) {
    return new ApiError(
      409,
      'このhost表示名は既に使われています',
      'host_identity_exists',
    );
  }
  if (message.includes('login_names.login_key')) {
    return new ApiError(
      409,
      'このhost user名は既に使われています',
      'login_name_exists',
    );
  }
  if (message.includes('companies.id')) {
    return new ApiError(
      409,
      'この会社IDは既に使われています',
      'company_id_exists',
    );
  }
  return new ApiError(
    409,
    '同じ値が既に使われています',
    'company_write_conflict',
  );
};

export const assertValidBillingEmail = (
  email: unknown,
  { required = false }: { required?: boolean } = {},
): string => {
  const normalized = normalizeBillingEmail(email);
  if (!normalized) {
    if (required)
      throw new ApiError(
        400,
        '契約メールアドレスを入力してください',
        'billing_email_required',
      );
    return '';
  }
  if (normalized.length > BILLING_EMAIL_MAX_LENGTH) {
    throw new ApiError(
      400,
      '契約メールアドレスは254文字以内で入力してください',
      'billing_email_too_long',
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new ApiError(
      400,
      '契約メールアドレスが不正です',
      'invalid_billing_email',
    );
  }
  return normalized;
};

export const normalizeStatus = (
  value: unknown,
  { defaultOnMissing = true }: { defaultOnMissing?: boolean } = {},
): CompanyStatus => {
  if (value === undefined || value === null || value === '') {
    if (defaultOnMissing) return 'active';
    throw new ApiError(
      400,
      '会社状態を指定してください',
      'company_status_required',
    );
  }
  const status = String(value).trim();
  if (isCompanyStatus(status)) return status;
  throw new ApiError(400, '会社状態が不正です', 'invalid_company_status');
};
export const normalizeProvisionedBy = (
  value: unknown,
): 'admin' | 'internal_api' => {
  const normalized = String(value || 'admin').trim();
  if (normalized === 'admin' || normalized === 'internal_api')
    return normalized;
  throw new ApiError(400, '作成経路が不正です', 'invalid_provisioned_by');
};

export const readSettingsObject = (input: InputRecord = {}): InputRecord => {
  if (!hasOwn(input, 'settings') || input.settings === undefined) return {};
  if (!isUnknownRecord(input.settings)) {
    throw new ApiError(400, 'settingsが不正です', 'invalid_settings');
  }
  return input.settings;
};

export const validateInternalCompanySettingsInput = (
  input: InputRecord = {},
) => {
  const settings = readSettingsObject(input);
  const planCode =
    settings.planCode === undefined
      ? 'small'
      : normalizeStrictCompanyPlanCode(settings.planCode);
  const defaults = getCompanyPlanFeatureDefaults(planCode);
  const closingDayEnabled = normalizeCompanySettingEnabled(
    settings.closingDayEnabled,
    defaults.closingDayEnabled,
  );
  const normalizedClosingDay = normalizeCompanyClosingDay(settings.closingDay);
  const closingDay = closingDayEnabled ? normalizedClosingDay : null;
  const timeRoundingEnabled = normalizeCompanySettingEnabled(
    settings.timeRoundingEnabled,
    defaults.timeRoundingEnabled,
  );
  const normalizedTimeRoundingMinutes = normalizeCompanyTimeRoundingMinutes(
    settings.timeRoundingMinutes,
  );
  const timeRoundingMinutes = timeRoundingEnabled
    ? normalizedTimeRoundingMinutes
    : 1;
  const overtimeEnabled = normalizeCompanySettingEnabled(
    settings.overtimeEnabled,
    defaults.overtimeEnabled,
  );
  const overtimeStartTime = normalizeCompanyOvertimeStartTime(
    settings.overtimeStartTime,
  );
  return {
    planCode,
    closingDayEnabled,
    closingDay,
    timeRoundingEnabled,
    timeRoundingMinutes,
    overtimeEnabled,
    overtimeStartTime,
  };
};

export const normalizeReason = (value: unknown, fallback: string): string => {
  const reason = String(value || '').trim();
  const normalized = reason || fallback;
  if (normalized.length > REASON_MAX_LENGTH) {
    throw new ApiError(
      400,
      `理由は${REASON_MAX_LENGTH}文字以内で入力してください`,
      'reason_too_long',
    );
  }
  return normalized;
};
