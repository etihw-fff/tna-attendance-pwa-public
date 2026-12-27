import { ApiError, hasOwn } from '../http';
import type { DbExecutor, DbTransactionalClient } from '../db/types';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { readActiveCompanyUserCount } from '../companyUsers';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import { isUnknownRecord } from '../../utils/unknownRecord';
import {
  getCompanyPlanFeatureDefaults,
  getCompanyPlanUserLimit,
} from '../../utils/companyPlans';
import { assertValidCompanyName } from '../companyInput';
import {
  normalizeCompanyClosingDay,
  normalizeCompanySettingEnabled,
  normalizeCompanyTimeRoundingMinutes,
  normalizeStrictCompanyPlanCode,
} from '../companySettingsNormalization';
import { assertNoActiveCompanyWriteLeases } from '../companyWriteLease';
import {
  assertValidBillingEmail,
  isDatabaseConstraintConflict,
  toCompanyConstraintConflictError,
} from './companyInput';
import {
  readCompanyAdminDetail,
  readCompanyAdminDetailSnapshot,
} from './companyReadModels';
import type { CompanyAdminDetail } from './companyReadModels';
import type { OperationContext } from './companyMutationSupport';

type InputRecord = Record<string, unknown>;
type SqlValue = string | number | bigint | boolean | null;
type SqlStatement = { sql: string; args: SqlValue[] };
type CompanySettingsUpdate = {
  statement: SqlStatement;
  userLimit: number | null;
};

const resolveSettingsValue = (
  input: InputRecord,
  key: string,
): { exists: boolean; value: unknown } => {
  if (hasOwn(input, key)) return { exists: true, value: input[key] };
  const settings = isUnknownRecord(input.settings) ? input.settings : null;
  if (settings && hasOwn(settings, key))
    return { exists: true, value: settings[key] };
  return { exists: false, value: undefined };
};

const resolveFeatureSetting = ({
  input,
  key,
  currentValue,
  fallback,
  partial,
}: {
  input: InputRecord;
  key: string;
  currentValue: boolean;
  fallback: boolean;
  partial: boolean;
}): 0 | 1 => {
  const value = resolveSettingsValue(input, key);
  if (value.exists)
    return normalizeCompanySettingEnabled(value.value, fallback);
  if (!partial) return fallback ? 1 : 0;
  return currentValue ? 1 : 0;
};

export const buildCompanySettingsUpdate = ({
  before,
  input = {},
  now,
  partial = false,
}: {
  before: CompanyAdminDetail;
  input?: InputRecord;
  now: number;
  partial?: boolean;
}): CompanySettingsUpdate => {
  const companyNameValue = resolveSettingsValue(input, 'companyName');
  const nameValue = resolveSettingsValue(input, 'name');
  const name = companyNameValue.exists
    ? assertValidCompanyName(companyNameValue.value)
    : nameValue.exists
      ? assertValidCompanyName(nameValue.value)
      : before.name;

  const planValue = resolveSettingsValue(input, 'planCode');
  const planCode = planValue.exists
    ? normalizeStrictCompanyPlanCode(planValue.value)
    : before.planCode;
  const defaults = getCompanyPlanFeatureDefaults(planCode);
  const userLimit = getCompanyPlanUserLimit(planCode);

  const closingDayEnabled = resolveFeatureSetting({
    input,
    key: 'closingDayEnabled',
    currentValue: before.closingDayEnabled,
    fallback: defaults.closingDayEnabled,
    partial,
  });
  const closingDayValue = resolveSettingsValue(input, 'closingDay');
  const closingDay = closingDayEnabled
    ? closingDayValue.exists
      ? normalizeCompanyClosingDay(closingDayValue.value)
      : before.closingDay
    : null;

  const timeRoundingEnabled = resolveFeatureSetting({
    input,
    key: 'timeRoundingEnabled',
    currentValue: before.timeRoundingEnabled,
    fallback: defaults.timeRoundingEnabled,
    partial,
  });
  const timeRoundingValue = resolveSettingsValue(input, 'timeRoundingMinutes');
  const timeRoundingMinutes = timeRoundingEnabled
    ? timeRoundingValue.exists
      ? normalizeCompanyTimeRoundingMinutes(timeRoundingValue.value)
      : before.timeRoundingMinutes
    : 1;

  const overtimeEnabled = resolveFeatureSetting({
    input,
    key: 'overtimeEnabled',
    currentValue: before.overtimeFeatureEnabled,
    fallback: defaults.overtimeEnabled,
    partial,
  });
  if (resolveSettingsValue(input, 'overtimeStartTime').exists) {
    throw new ApiError(
      400,
      '残業開始時刻はHost設定から変更してください',
      'overtime_policy_host_owned',
    );
  }

  const expectedCompanyUpdatedAt = hasOwn(input, 'expectedCompanyUpdatedAt')
    ? input.expectedCompanyUpdatedAt
    : null;
  if (
    expectedCompanyUpdatedAt !== null &&
    (typeof expectedCompanyUpdatedAt !== 'number' ||
      !Number.isSafeInteger(expectedCompanyUpdatedAt) ||
      expectedCompanyUpdatedAt < 0)
  ) {
    throw new ApiError(
      400,
      '会社更新時刻が不正です。再読み込みしてください',
      'invalid_company_updated_at',
    );
  }

  return {
    userLimit,
    statement: {
      sql: `UPDATE companies
            SET name = ?, plan_code = ?, closing_day_enabled = ?, closing_day = ?, time_rounding_enabled = ?, time_rounding_minutes = ?, overtime_enabled = ?, updated_at = MAX(?, updated_at + 1)
            WHERE id = ?
              AND (? IS NULL OR updated_at = ?)
              AND (? IS NULL OR (SELECT COUNT(*) FROM users WHERE company_id = companies.id AND is_active = 1) <= ?)`,
      args: [
        name,
        planCode,
        closingDayEnabled,
        closingDay,
        timeRoundingEnabled,
        timeRoundingMinutes,
        overtimeEnabled,
        now,
        before.id,
        expectedCompanyUpdatedAt,
        expectedCompanyUpdatedAt,
        userLimit,
        userLimit,
      ],
    },
  };
};

export const throwUserLimitExceededIfNeeded = async (
  db: DbExecutor,
  { companyId, userLimit }: { companyId: string; userLimit: number | null },
): Promise<void> => {
  if (userLimit === null) return;
  const activeUserCount = await readActiveCompanyUserCount(db, companyId);
  if (activeUserCount > userLimit) {
    throw new ApiError(
      409,
      `現在のactive user数（${activeUserCount}名）が変更後の上限（${userLimit}名）を超えています`,
      'plan_user_limit_exceeded',
    );
  }
};

export const updateCompanySettings = async (
  db: DbTransactionalClient,
  companyId: string,
  input: InputRecord = {},
  {
    partial = true,
    operationContext = null,
  }: { partial?: boolean; operationContext?: OperationContext | null } = {},
) => {
  await assertManagementSchemaReady(db);
  let before: CompanyAdminDetail | null = null;
  let userLimit: number | null = null;
  const now = Date.now();
  const result = await runManagementCompanyWriteTransaction(
    db,
    companyId,
    async (tx) => {
      await assertNoActiveCompanyWriteLeases(tx, companyId);
      before = await readCompanyAdminDetailSnapshot(tx, companyId);
      const settingsUpdate = buildCompanySettingsUpdate({
        before,
        input,
        now,
        partial,
      });
      userLimit = settingsUpdate.userLimit;
      const updateResult = await tx.execute(settingsUpdate.statement);
      if (updateResult.rowsAffected === 1 && operationContext) {
        await tx.execute(
          operationContext.createAppliedCheckpointStatement({
            companyId,
            now,
          }),
        );
        await tx.execute(
          operationContext.createSecurityEventStatement({ companyId, now }),
        );
      }
      return updateResult;
    },
    { expectedCompanyGenerationId: operationContext?.companyGenerationId },
  );
  if (result.rowsAffected !== 1) {
    await throwUserLimitExceededIfNeeded(db, {
      companyId,
      userLimit,
    });
    throw new ApiError(
      409,
      '会社設定を更新できませんでした。再読み込みしてからやり直してください',
      'company_update_conflict',
    );
  }
  return { after: await readCompanyAdminDetail(db, companyId) };
};

export const updateCompanyBillingEmail = async (
  db: DbTransactionalClient,
  companyId: string,
  email: unknown,
): Promise<{ after: CompanyAdminDetail }> => {
  await assertManagementSchemaReady(db);
  const billingEmail = assertValidBillingEmail(email, { required: true });
  const now = Date.now();
  let after: CompanyAdminDetail | null = null;
  let updateResult;
  try {
    updateResult = await runManagementCompanyWriteTransaction(
      db,
      companyId,
      async (tx) => {
        await assertNoActiveCompanyWriteLeases(tx, companyId);
        const targetCompany = await tx.execute({
          sql: 'SELECT id FROM companies WHERE id = ? LIMIT 1',
          args: [companyId],
        });
        if (!targetCompany.rows[0])
          throw new ApiError(404, '会社が見つかりません', 'company_not_found');
        const existingEmail = await tx.execute({
          sql: 'SELECT id FROM companies WHERE billing_email = ? AND id <> ? LIMIT 1',
          args: [billingEmail, companyId],
        });
        if (existingEmail.rows[0]) {
          throw new ApiError(
            409,
            'このメールアドレスは別の会社に紐づいています',
            'billing_email_exists',
          );
        }
        const result = await tx.execute({
          sql: 'UPDATE companies SET billing_email = ?, updated_at = ? WHERE id = ?',
          args: [billingEmail, now, companyId],
        });
        if (result.rowsAffected === 1)
          after = await readCompanyAdminDetailSnapshot(tx, companyId);
        return result;
      },
    );
  } catch (error) {
    if (isDatabaseConstraintConflict(error))
      throw toCompanyConstraintConflictError(error);
    throw error;
  }
  if (updateResult.rowsAffected !== 1)
    throw new ApiError(404, '会社が見つかりません', 'company_not_found');
  if (!after)
    throw new ApiError(
      500,
      '契約メールアドレス更新結果を確認できませんでした',
      'company_billing_email_update_result_missing',
    );
  return { after };
};
