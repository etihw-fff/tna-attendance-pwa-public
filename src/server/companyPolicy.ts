import { ApiError } from './http';
import { getCompanyPlan, type CompanyPlanCode } from '../utils/companyPlans';
import { assertManagementSchemaReady } from './db/managementSchema';
import {
  readStoredBreakPresetMinutes,
  readStoredClosingDay,
  readStoredCompanyPlanCode,
  readStoredTimeRoundingMinutes,
} from './companyStoredSettings';
import { BREAK_INPUT_MODES } from '../utils/breakSettings';
import type { BreakInputMode } from '../utils/breakSettings';
import {
  readOvertimePolicies,
  resolveOvertimePolicyForDateFromPolicies,
  todayISOInTimeZone,
} from './overtimePolicies';
import {
  assertCompanyGenerationCurrent,
  readCompanyStatus,
} from './companyGeneration';
import {
  readNullableDbInteger,
  readNullableDbString,
  readRequiredDbBoolean,
  readRequiredDbEnum,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import type { DbExecutor } from './db/types';
import type { OvertimePolicy } from './overtimePolicyCore';

export type CompanyPolicy = {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  planCode: CompanyPlanCode;
  planLabel: string;
  userLimit: number | null;
  closingDayEnabled: boolean;
  closingDay: number | null;
  timeRoundingEnabled: boolean;
  timeRoundingMinutes: number;
  breakInputMode: BreakInputMode;
  breakPresetMinutes: number[];
  overtimeFeatureEnabled: boolean;
  overtimeEnabled: boolean;
  overtimeStartTime: string;
  overtimePolicies: OvertimePolicy[];
  suspendedReason: string | null;
  suspendedAt: number | null;
};

export type SerializedCompanyPolicy = Omit<
  CompanyPolicy,
  'status' | 'suspendedReason' | 'suspendedAt'
>;

export const serializeCompanyPolicy = (
  company: CompanyPolicy,
): SerializedCompanyPolicy => ({
  id: company.id,
  name: company.name,
  planCode: company.planCode,
  planLabel: company.planLabel,
  userLimit: company.userLimit,
  closingDayEnabled: company.closingDayEnabled,
  closingDay: company.closingDay,
  timeRoundingEnabled: company.timeRoundingEnabled,
  timeRoundingMinutes: company.timeRoundingMinutes,
  breakInputMode: company.breakInputMode,
  breakPresetMinutes: company.breakPresetMinutes,
  overtimeFeatureEnabled: company.overtimeFeatureEnabled,
  overtimeEnabled: company.overtimeEnabled,
  overtimeStartTime: company.overtimeStartTime,
  overtimePolicies: company.overtimePolicies,
});

export const readCompanyPolicyAfterSchemaReady = async (
  db: DbExecutor,
  companyId: string,
  { date = todayISOInTimeZone() }: { date?: string } = {},
): Promise<CompanyPolicy> => {
  const result = await db.execute({
    sql: `SELECT id, name, status, plan_code, generation_id, closing_day_enabled, closing_day, time_rounding_enabled, time_rounding_minutes, break_input_mode, break_preset_minutes, overtime_enabled, suspended_reason, suspended_at
          FROM companies
          WHERE id = ?
          LIMIT 1`,
    args: [companyId],
  });
  const row = result.rows[0];
  if (!row)
    throw new ApiError(404, '会社が見つかりません', 'company_not_found');

  const id = readRequiredDbNonEmptyString(row.id, 'companies.id');
  const name = readRequiredDbNonEmptyString(row.name, 'companies.name');
  const status = readCompanyStatus(row.status);
  const planCode = readStoredCompanyPlanCode(row.plan_code);
  const plan = getCompanyPlan(planCode);
  const closingDayEnabled = readRequiredDbBoolean(
    row.closing_day_enabled,
    'companies.closing_day_enabled',
  );
  const closingDay = readStoredClosingDay(row.closing_day);
  const timeRoundingEnabled = readRequiredDbBoolean(
    row.time_rounding_enabled,
    'companies.time_rounding_enabled',
  );
  const timeRoundingMinutes = readStoredTimeRoundingMinutes(
    row.time_rounding_minutes,
  );
  const breakInputMode = readRequiredDbEnum(
    row.break_input_mode,
    'companies.break_input_mode',
    BREAK_INPUT_MODES,
  );
  const breakPresetMinutes = readStoredBreakPresetMinutes(
    row.break_preset_minutes,
  );
  const overtimeFeatureEnabled = readRequiredDbBoolean(
    row.overtime_enabled,
    'companies.overtime_enabled',
  );
  const companyGenerationId = readRequiredDbNonEmptyString(
    row.generation_id,
    'companies.generation_id',
  );
  const overtimePolicies = await readOvertimePolicies(db, companyId);
  await assertCompanyGenerationCurrent(db, {
    companyId,
    expectedCompanyGenerationId: companyGenerationId,
    allowDeleteLifecycle: true,
  });
  const effectiveOvertimePolicy = resolveOvertimePolicyForDateFromPolicies(
    overtimePolicies,
    { date },
  );

  return {
    id,
    name,
    status,
    planCode,
    planLabel: plan.label,
    userLimit: plan.userLimit,
    closingDayEnabled,
    closingDay: closingDayEnabled ? closingDay : null,
    timeRoundingEnabled,
    timeRoundingMinutes: timeRoundingEnabled ? timeRoundingMinutes : 1,
    breakInputMode,
    breakPresetMinutes,
    overtimeFeatureEnabled,
    overtimeEnabled:
      overtimeFeatureEnabled && effectiveOvertimePolicy.overtimeEnabled,
    overtimeStartTime: effectiveOvertimePolicy.overtimeStartTime,
    overtimePolicies,
    suspendedReason: readNullableDbString(
      row.suspended_reason,
      'companies.suspended_reason',
    ),
    suspendedAt: readNullableDbInteger(
      row.suspended_at,
      'companies.suspended_at',
    ),
  };
};

export const readCompanyPolicy = async (
  db: DbExecutor,
  companyId: string,
  options: { date?: string } = {},
): Promise<CompanyPolicy> => {
  await assertManagementSchemaReady(db);
  return readCompanyPolicyAfterSchemaReady(db, companyId, options);
};
