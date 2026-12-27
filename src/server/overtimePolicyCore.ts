import { ApiError } from './http';
import {
  normalizeOvertimeEnabled,
  normalizeOvertimeStartTime,
  selectOvertimePolicyForDate,
  validateOvertimeStartTime,
} from '../utils/overtimeSettings';
import { isValidISOCalendarDate } from '../utils/dateTime';
import { businessDateISO } from '../utils/japanTime';
import {
  readRequiredDbBoolean,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import type { DbExecutor } from './db/types';

type OvertimePolicyLike = {
  companyId?: unknown;
  effectiveFrom?: unknown;
  overtimeEnabled?: unknown;
  overtimeStartTime?: unknown;
  revision?: unknown;
};

export type OvertimePolicy = {
  companyId: string;
  effectiveFrom: string;
  overtimeEnabled: boolean;
  overtimeStartTime: string;
  revision: number;
};

type ResolvedOvertimePolicy = {
  overtimeEnabled: boolean;
  overtimeStartTime: string;
  revision: number;
};

type OvertimePolicyInput = {
  overtimeEnabled: unknown;
  overtimeStartTime: unknown;
  effectiveFrom?: unknown;
  allowPast?: boolean;
};

export const todayISOInTimeZone = (): string => businessDateISO();

export const assertValidOvertimePolicyDate = (
  date: unknown,
  { allowPast = true }: { allowPast?: boolean } = {},
): string => {
  const text = String(date || '').trim();
  if (!isValidISOCalendarDate(text)) {
    throw new ApiError(
      400,
      '適用開始日を正しく入力してください',
      'invalid_overtime_effective_from',
    );
  }
  if (!allowPast && text < todayISOInTimeZone()) {
    throw new ApiError(
      400,
      '適用開始日は今日以降で指定してください',
      'overtime_effective_from_in_past',
    );
  }
  return text;
};

export const normalizeOvertimePolicyInput = ({
  overtimeEnabled,
  overtimeStartTime,
  effectiveFrom = todayISOInTimeZone(),
  allowPast = false,
}: OvertimePolicyInput): Omit<OvertimePolicy, 'companyId' | 'revision'> => {
  const validationError = validateOvertimeStartTime(overtimeStartTime);
  if (validationError) {
    throw new ApiError(400, validationError, 'invalid_overtime_start_time');
  }
  return {
    effectiveFrom: assertValidOvertimePolicyDate(effectiveFrom, { allowPast }),
    overtimeEnabled: normalizeOvertimeEnabled(overtimeEnabled),
    overtimeStartTime: normalizeOvertimeStartTime(overtimeStartTime),
  };
};

export const readStoredOvertimePolicyDate = (
  value: unknown,
  field: string,
): string => {
  const date = readRequiredDbNonEmptyString(value, field);
  if (!isValidISOCalendarDate(date)) {
    throw new Error(
      `Database row invariant violation: ${field} must be a valid ISO date`,
    );
  }
  return date;
};

const readStoredOvertimeStartTime = (value: unknown, field: string): string => {
  const time = readRequiredDbNonEmptyString(value, field);
  if (validateOvertimeStartTime(time)) {
    throw new Error(
      `Database row invariant violation: ${field} must be a valid clock time`,
    );
  }
  return time;
};

export const readStoredOvertimePolicyRevision = (
  value: unknown,
  field: string,
): number => {
  const revision = readRequiredDbInteger(value, field);
  if (revision < 1)
    throw new Error(
      `Database row invariant violation: ${field} must be at least 1`,
    );
  return revision;
};

const serializeStoredOvertimePolicy = (
  row: Record<string, unknown>,
): OvertimePolicy => ({
  companyId: readRequiredDbNonEmptyString(
    row.company_id,
    'company_overtime_policies.company_id',
  ),
  effectiveFrom: readStoredOvertimePolicyDate(
    row.effective_from,
    'company_overtime_policies.effective_from',
  ),
  overtimeEnabled: readRequiredDbBoolean(
    row.overtime_enabled,
    'company_overtime_policies.overtime_enabled',
  ),
  overtimeStartTime: readStoredOvertimeStartTime(
    row.overtime_start_time,
    'company_overtime_policies.overtime_start_time',
  ),
  revision: readStoredOvertimePolicyRevision(
    row.revision,
    'company_overtime_policies.revision',
  ),
});

export const readOvertimePolicies = async (
  db: DbExecutor,
  companyId: string,
): Promise<OvertimePolicy[]> => {
  const result = await db.execute({
    sql: `SELECT company_id, effective_from, overtime_enabled, overtime_start_time, revision
          FROM company_overtime_policies
          WHERE company_id = ?
          ORDER BY effective_from ASC`,
    args: [companyId],
  });
  return result.rows.map((row) => serializeStoredOvertimePolicy(row));
};

export const readNextOvertimePolicyEffectiveFrom = (
  policies: readonly OvertimePolicy[] = [],
  effectiveFrom?: unknown,
): string | null => {
  const current = assertValidOvertimePolicyDate(effectiveFrom);
  for (const policy of policies) {
    const candidate = policy.effectiveFrom;
    if (candidate && candidate > current)
      return assertValidOvertimePolicyDate(candidate);
  }
  return null;
};

const readFallbackRevision = (source: OvertimePolicyLike): number => {
  if (source.revision === undefined) return 1;
  const revision = Number(source.revision);
  if (!Number.isInteger(revision) || revision < 1) {
    throw new Error(
      'Overtime policy invariant violation: revision must be a positive integer',
    );
  }
  return revision;
};

export const resolveOvertimePolicyForDateFromPolicies = (
  policies: readonly OvertimePolicy[] = [],
  {
    date,
    fallback = {},
  }: { date?: unknown; fallback?: OvertimePolicyLike } = {},
): ResolvedOvertimePolicy => {
  const attendanceDate = assertValidOvertimePolicyDate(date);
  const selected = selectOvertimePolicyForDate(policies, attendanceDate);
  if (selected) {
    return {
      overtimeEnabled: selected.overtimeEnabled,
      overtimeStartTime: selected.overtimeStartTime,
      revision: selected.revision,
    };
  }
  return {
    overtimeEnabled: normalizeOvertimeEnabled(fallback.overtimeEnabled),
    overtimeStartTime: normalizeOvertimeStartTime(fallback.overtimeStartTime),
    revision: readFallbackRevision(fallback),
  };
};

export const readOvertimePolicyForDate = async (
  db: DbExecutor,
  {
    companyId,
    date,
    fallback = {},
  }: { companyId: string; date: unknown; fallback?: OvertimePolicyLike },
): Promise<ResolvedOvertimePolicy> => {
  const attendanceDate = assertValidOvertimePolicyDate(date);
  const result = await db.execute({
    sql: `SELECT overtime_enabled, overtime_start_time, revision
          FROM company_overtime_policies
          WHERE company_id = ? AND effective_from <= ?
          ORDER BY effective_from DESC
          LIMIT 1`,
    args: [companyId, attendanceDate],
  });
  const row = result.rows[0];
  if (row) {
    return {
      overtimeEnabled: readRequiredDbBoolean(
        row.overtime_enabled,
        'company_overtime_policies.overtime_enabled',
      ),
      overtimeStartTime: readStoredOvertimeStartTime(
        row.overtime_start_time,
        'company_overtime_policies.overtime_start_time',
      ),
      revision: readStoredOvertimePolicyRevision(
        row.revision,
        'company_overtime_policies.revision',
      ),
    };
  }
  return resolveOvertimePolicyForDateFromPolicies([], {
    date: attendanceDate,
    fallback,
  });
};
