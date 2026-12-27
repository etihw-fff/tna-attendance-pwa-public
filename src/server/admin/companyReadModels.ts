import { ApiError } from '../http';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { readActiveCompanyUserCount } from '../companyUsers';
import {
  readNullableDbInteger,
  readNullableDbString,
  readRequiredDbBoolean,
  readRequiredDbEnum,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import type { DbExecutor } from '../db/types';
import {
  readStoredClosingDay,
  readStoredCompanyPlanCode,
  readStoredTimeRoundingMinutes,
} from '../companyStoredSettings';
import { readCompanyStatus } from '../companyGeneration';
import { getCompanyPlan, type CompanyPlanCode } from '../../utils/companyPlans';
import { INTERNAL_API_LOG_STATUSES } from '../../utils/runtimeContracts';
import type {
  CompanyStatus,
  InternalApiLogStatus,
} from '../../utils/runtimeContracts';
import {
  readOvertimePolicies,
  readOvertimePolicyForDate,
  readOvertimeReconciliationJobs,
  resolveOvertimePolicyForDateFromPolicies,
  todayISOInTimeZone,
} from '../overtimePolicies';
import { assertValidBillingEmail } from './companyInput';

type CompanyHostSnapshot = {
  id: string;
  companyId: string;
  displayName: string;
  loginName: string;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
};

type CompanyDatabaseSnapshot = {
  companyId: string;
  dbName: string;
  dbUrl: string;
  tokenStored: boolean;
  tokenExpiresAt: number | null;
  createdAt: number;
  updatedAt: number;
};

type CompanyInternalApiLogSnapshot = {
  requestId: string;
  action: string;
  companyId: string | null;
  status: InternalApiLogStatus;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
};

export type CompanyAdminDetail = {
  id: string;
  name: string;
  billingEmail: string | null;
  status: CompanyStatus;
  suspendedReason: string | null;
  suspendedAt: number | null;
  provisionedBy: string;
  planCode: CompanyPlanCode;
  planLabel: string;
  userLimit: number | null;
  closingDayEnabled: boolean;
  closingDay: number | null;
  timeRoundingEnabled: boolean;
  timeRoundingMinutes: number;
  overtimeFeatureEnabled: boolean;
  overtimeEnabled: boolean;
  overtimeStartTime: string;
  createdAt: number;
  updatedAt: number;
  activeUserCount: number;
  hosts: CompanyHostSnapshot[];
  database: CompanyDatabaseSnapshot | null;
  internalApiLogs: CompanyInternalApiLogSnapshot[];
  overtimePolicies: Awaited<ReturnType<typeof readOvertimePolicies>>;
  overtimeReconciliationJobs: Awaited<
    ReturnType<typeof readOvertimeReconciliationJobs>
  >;
};

export type CompanyAdminDetailWithGeneration = CompanyAdminDetail & {
  generationId: string;
};

type CompanyAdminDetailReadOptions = {
  date?: string;
  includeInternalGeneration?: boolean;
};

const readCompanyHost = (
  row: Record<string, unknown>,
): CompanyHostSnapshot => ({
  id: readRequiredDbNonEmptyString(row.id, 'hosts.id'),
  companyId: readRequiredDbNonEmptyString(row.company_id, 'hosts.company_id'),
  displayName: readRequiredDbNonEmptyString(
    row.display_name,
    'hosts.display_name',
  ),
  loginName: readRequiredDbNonEmptyString(row.login_name, 'hosts.login_name'),
  isActive: readRequiredDbBoolean(row.is_active, 'hosts.is_active'),
  createdAt: readRequiredDbInteger(row.created_at, 'hosts.created_at'),
  updatedAt: readRequiredDbInteger(row.updated_at, 'hosts.updated_at'),
});

const readCompanyDatabase = (
  row: Record<string, unknown> | undefined,
): CompanyDatabaseSnapshot | null => {
  if (!row) return null;
  return {
    companyId: readRequiredDbNonEmptyString(
      row.company_id,
      'company_databases.company_id',
    ),
    dbName: readRequiredDbNonEmptyString(
      row.db_name,
      'company_databases.db_name',
    ),
    dbUrl: readRequiredDbNonEmptyString(row.db_url, 'company_databases.db_url'),
    tokenStored: readRequiredDbBoolean(
      row.token_stored,
      'company_databases.token_stored',
    ),
    tokenExpiresAt: readNullableDbInteger(
      row.token_expires_at,
      'company_databases.token_expires_at',
    ),
    createdAt: readRequiredDbInteger(
      row.created_at,
      'company_databases.created_at',
    ),
    updatedAt: readRequiredDbInteger(
      row.updated_at,
      'company_databases.updated_at',
    ),
  };
};

const readInternalApiLog = (
  row: Record<string, unknown>,
): CompanyInternalApiLogSnapshot => ({
  requestId: readRequiredDbNonEmptyString(
    row.request_id,
    'internal_api_logs.request_id',
  ),
  action: readRequiredDbNonEmptyString(row.action, 'internal_api_logs.action'),
  companyId: readNullableDbString(
    row.company_id,
    'internal_api_logs.company_id',
  ),
  status: readRequiredDbEnum(
    row.status,
    'internal_api_logs.status',
    INTERNAL_API_LOG_STATUSES,
  ),
  errorCode: readNullableDbString(
    row.error_code,
    'internal_api_logs.error_code',
  ),
  errorMessage: readNullableDbString(
    row.error_message,
    'internal_api_logs.error_message',
  ),
  createdAt: readRequiredDbInteger(
    row.created_at,
    'internal_api_logs.created_at',
  ),
  updatedAt: readRequiredDbInteger(
    row.updated_at,
    'internal_api_logs.updated_at',
  ),
});

export function readCompanyAdminDetailSnapshot(
  db: DbExecutor,
  companyId: string,
  options: { date?: string; includeInternalGeneration: true },
): Promise<CompanyAdminDetailWithGeneration>;
export function readCompanyAdminDetailSnapshot(
  db: DbExecutor,
  companyId: string,
  options?: { date?: string; includeInternalGeneration?: false },
): Promise<CompanyAdminDetail>;
export function readCompanyAdminDetailSnapshot(
  db: DbExecutor,
  companyId: string,
  options: CompanyAdminDetailReadOptions,
): Promise<CompanyAdminDetail | CompanyAdminDetailWithGeneration>;
export async function readCompanyAdminDetailSnapshot(
  db: DbExecutor,
  companyId: string,
  {
    date = todayISOInTimeZone(),
    includeInternalGeneration = false,
  }: CompanyAdminDetailReadOptions = {},
): Promise<CompanyAdminDetail | CompanyAdminDetailWithGeneration> {
  const companyResult = await db.execute({
    sql: `SELECT id, generation_id, name, billing_email, status, plan_code, closing_day_enabled, closing_day, time_rounding_enabled, time_rounding_minutes, overtime_enabled,
                 suspended_reason, suspended_at, provisioned_by, created_at, updated_at
          FROM companies WHERE id = ? LIMIT 1`,
    args: [companyId],
  });
  const company = companyResult.rows[0];
  if (!company)
    throw new ApiError(404, '会社が見つかりません', 'company_not_found');

  const hosts = await db.execute({
    sql: `SELECT id, company_id, display_name, login_name, is_active, created_at, updated_at
          FROM hosts WHERE company_id = ? ORDER BY created_at ASC, id ASC`,
    args: [companyId],
  });
  const activeUserCount = await readActiveCompanyUserCount(db, companyId);
  const companyDb = await db.execute({
    sql: `SELECT company_id, db_name, db_url, db_auth_token_sealed IS NOT NULL AS token_stored, token_expires_at, created_at, updated_at
          FROM company_databases WHERE company_id = ? LIMIT 1`,
    args: [companyId],
  });
  const internalLogs = await db.execute({
    sql: `SELECT request_id, action, company_id, status, error_code, error_message, created_at, updated_at
          FROM internal_api_logs
          WHERE company_id = ?
          ORDER BY created_at DESC, request_id ASC
          LIMIT 20`,
    args: [companyId],
  });
  const overtimePolicies = await readOvertimePolicies(db, companyId);
  const overtimeReconciliationJobs = await readOvertimeReconciliationJobs(
    db,
    companyId,
  );

  const id = readRequiredDbNonEmptyString(company.id, 'companies.id');
  const generationId = readRequiredDbNonEmptyString(
    company.generation_id,
    'companies.generation_id',
  );
  const planCode = readStoredCompanyPlanCode(company.plan_code);
  const plan = getCompanyPlan(planCode);
  const closingDayEnabled = readRequiredDbBoolean(
    company.closing_day_enabled,
    'companies.closing_day_enabled',
  );
  const closingDay = readStoredClosingDay(company.closing_day);
  const timeRoundingEnabled = readRequiredDbBoolean(
    company.time_rounding_enabled,
    'companies.time_rounding_enabled',
  );
  const timeRoundingMinutes = readStoredTimeRoundingMinutes(
    company.time_rounding_minutes,
  );
  const overtimeFeatureEnabled = readRequiredDbBoolean(
    company.overtime_enabled,
    'companies.overtime_enabled',
  );
  const currentOvertimePolicy = resolveOvertimePolicyForDateFromPolicies(
    overtimePolicies,
    { date },
  );

  const snapshot: CompanyAdminDetail = {
    id,
    name: readRequiredDbNonEmptyString(company.name, 'companies.name'),
    billingEmail: readNullableDbString(
      company.billing_email,
      'companies.billing_email',
    ),
    status: readCompanyStatus(company.status),
    suspendedReason: readNullableDbString(
      company.suspended_reason,
      'companies.suspended_reason',
    ),
    suspendedAt: readNullableDbInteger(
      company.suspended_at,
      'companies.suspended_at',
    ),
    provisionedBy: readRequiredDbNonEmptyString(
      company.provisioned_by,
      'companies.provisioned_by',
    ),
    planCode,
    planLabel: plan.label,
    userLimit: plan.userLimit,
    closingDayEnabled,
    closingDay: closingDayEnabled ? closingDay : null,
    timeRoundingEnabled,
    timeRoundingMinutes: timeRoundingEnabled ? timeRoundingMinutes : 1,
    overtimeFeatureEnabled,
    overtimeEnabled:
      overtimeFeatureEnabled && currentOvertimePolicy.overtimeEnabled,
    overtimeStartTime: currentOvertimePolicy.overtimeStartTime,
    createdAt: readRequiredDbInteger(
      company.created_at,
      'companies.created_at',
    ),
    updatedAt: readRequiredDbInteger(
      company.updated_at,
      'companies.updated_at',
    ),
    activeUserCount,
    hosts: hosts.rows.map(readCompanyHost),
    database: readCompanyDatabase(companyDb.rows[0]),
    internalApiLogs: internalLogs.rows.map(readInternalApiLog),
    overtimePolicies,
    overtimeReconciliationJobs,
  };
  if (includeInternalGeneration) return { ...snapshot, generationId };
  return snapshot;
}

export function readCompanyAdminDetail(
  db: DbExecutor,
  companyId: string,
  options: { date?: string; includeInternalGeneration: true },
): Promise<CompanyAdminDetailWithGeneration>;
export function readCompanyAdminDetail(
  db: DbExecutor,
  companyId: string,
  options?: { date?: string; includeInternalGeneration?: false },
): Promise<CompanyAdminDetail>;
export function readCompanyAdminDetail(
  db: DbExecutor,
  companyId: string,
  options: CompanyAdminDetailReadOptions,
): Promise<CompanyAdminDetail | CompanyAdminDetailWithGeneration>;
export async function readCompanyAdminDetail(
  db: DbExecutor,
  companyId: string,
  options: CompanyAdminDetailReadOptions = {},
): Promise<CompanyAdminDetail | CompanyAdminDetailWithGeneration> {
  await assertManagementSchemaReady(db);
  return readCompanyAdminDetailSnapshot(db, companyId, options);
}

export const listAdminCompanies = async (db: DbExecutor) => {
  await assertManagementSchemaReady(db);
  const result = await db.execute({
    sql: `SELECT c.id, c.name, c.status, c.plan_code, c.closing_day_enabled, c.time_rounding_enabled, c.overtime_enabled,
                 c.suspended_reason, c.provisioned_by,
                 COUNT(CASE WHEN u.is_active = 1 THEN 1 END) AS active_user_count,
                 cd.db_name AS db_name
          FROM companies c
          LEFT JOIN users u ON u.company_id = c.id
          LEFT JOIN company_databases cd ON cd.company_id = c.id
          GROUP BY c.id
          ORDER BY c.created_at DESC, c.id ASC`,
    args: [],
  });
  return result.rows.map((row) => {
    const id = readRequiredDbNonEmptyString(row.id, 'companies.id');
    const planCode = readStoredCompanyPlanCode(row.plan_code);
    const plan = getCompanyPlan(planCode);
    const closingDayEnabled = readRequiredDbBoolean(
      row.closing_day_enabled,
      'companies.closing_day_enabled',
    );
    const timeRoundingEnabled = readRequiredDbBoolean(
      row.time_rounding_enabled,
      'companies.time_rounding_enabled',
    );
    const overtimeFeatureEnabled = readRequiredDbBoolean(
      row.overtime_enabled,
      'companies.overtime_enabled',
    );
    return {
      id,
      name: readRequiredDbNonEmptyString(row.name, 'companies.name'),
      status: readCompanyStatus(row.status),
      suspendedReason: readNullableDbString(
        row.suspended_reason,
        'companies.suspended_reason',
      ),
      provisionedBy: readRequiredDbNonEmptyString(
        row.provisioned_by,
        'companies.provisioned_by',
      ),
      planCode,
      userLimit: plan.userLimit,
      closingDayEnabled,
      timeRoundingEnabled,
      overtimeFeatureEnabled,
      activeUserCount: readRequiredDbInteger(
        row.active_user_count,
        'companies.active_user_count',
      ),
      dbName: readNullableDbString(row.db_name, 'company_databases.db_name'),
    };
  });
};

export const findCompanyByBillingEmail = async (
  db: DbExecutor,
  email: unknown,
  { date = todayISOInTimeZone() }: { date?: string } = {},
) => {
  await assertManagementSchemaReady(db);
  const billingEmail = assertValidBillingEmail(email, { required: true });
  const result = await db.execute({
    sql: `SELECT c.id, c.name, c.status, c.plan_code, c.closing_day_enabled, c.closing_day, c.time_rounding_enabled, c.time_rounding_minutes, c.overtime_enabled,
                 cd.company_id AS db_company_id,
                 h.display_name AS host_display_name,
                 h.login_name AS host_login_name
          FROM companies c
          LEFT JOIN company_databases cd ON cd.company_id = c.id
          LEFT JOIN hosts h ON h.company_id = c.id AND h.is_active = 1
          WHERE c.billing_email = ?
          ORDER BY h.created_at ASC, h.id ASC
          LIMIT 1`,
    args: [billingEmail],
  });
  const row = result.rows[0];
  if (!row) return null;

  const id = readRequiredDbNonEmptyString(row.id, 'companies.id');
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
  const overtimeFeatureEnabled = readRequiredDbBoolean(
    row.overtime_enabled,
    'companies.overtime_enabled',
  );
  const currentOvertimePolicy = await readOvertimePolicyForDate(db, {
    companyId: id,
    date,
  });
  const hostLoginName = readNullableDbString(
    row.host_login_name,
    'hosts.login_name',
  );

  return {
    id,
    name: readRequiredDbNonEmptyString(row.name, 'companies.name'),
    status: readCompanyStatus(row.status),
    planCode,
    userLimit: plan.userLimit,
    closingDayEnabled,
    closingDay: closingDayEnabled ? closingDay : null,
    timeRoundingEnabled,
    timeRoundingMinutes: timeRoundingEnabled ? timeRoundingMinutes : 1,
    overtimeFeatureEnabled,
    overtimeEnabled:
      overtimeFeatureEnabled && currentOvertimePolicy.overtimeEnabled,
    overtimeStartTime: currentOvertimePolicy.overtimeStartTime,
    hasDatabase: Boolean(
      readNullableDbString(row.db_company_id, 'company_databases.company_id'),
    ),
    host: hostLoginName
      ? {
          displayName: readRequiredDbNonEmptyString(
            row.host_display_name,
            'hosts.display_name',
          ),
          loginName: hostLoginName,
        }
      : null,
  };
};
