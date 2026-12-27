import { ApiError } from './http';
import {
  readNullableDbEnum,
  readRequiredDbEnum,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import type { DbExecutor } from './db/types';
import { COMPANY_STATUSES } from '../utils/runtimeContracts';
import type { CompanyStatus } from '../utils/runtimeContracts';

export type { CompanyStatus } from '../utils/runtimeContracts';
export type CompanyDeleteState = 'deleting' | 'delete_failed';

export type CompanyGenerationSnapshot = {
  companyId: string;
  companyGenerationId: string;
  status: CompanyStatus;
  deleteState: CompanyDeleteState | null;
};

export const isSupersededCompanyGenerationErrorCode = (
  value: unknown,
): boolean =>
  value === 'company_not_found' || value === 'company_generation_mismatch';

export const readCompanyDeleteState = (
  value: unknown,
): CompanyDeleteState | null =>
  readNullableDbEnum(value, 'companies.delete_state', [
    'deleting',
    'delete_failed',
  ] as const);

export const readCompanyStatus = (value: unknown): CompanyStatus =>
  readRequiredDbEnum(value, 'companies.status', COMPANY_STATUSES);

export const normalizeCompanyGenerationId = (value: unknown): string =>
  String(value || '').trim();
const COMPANY_GENERATION_ID_PATTERN =
  /^company_generation_[A-Za-z0-9_-]{1,128}$/u;

export const assertValidCompanyGenerationId = (
  value: unknown,
  {
    required = true,
    requiredMessage = '会社状態が変更されています。再ログインしてからやり直してください',
    invalidMessage = '会社状態が不正です。再読み込みしてからやり直してください',
  }: {
    required?: boolean;
    requiredMessage?: string;
    invalidMessage?: string;
  } = {},
): string => {
  const normalized = normalizeCompanyGenerationId(value);
  if (!normalized) {
    if (!required) return '';
    throw new ApiError(409, requiredMessage, 'company_generation_required');
  }
  if (!COMPANY_GENERATION_ID_PATTERN.test(normalized)) {
    throw new ApiError(400, invalidMessage, 'invalid_company_generation_id');
  }
  return normalized;
};

export const readRequiredCompanyGenerationId = async (
  db: DbExecutor,
  companyId: string,
): Promise<string> => {
  const row = (
    await db.execute({
      sql: 'SELECT generation_id FROM companies WHERE id = ? LIMIT 1',
      args: [companyId],
    })
  ).rows[0];
  if (!row)
    throw new Error(
      'Database row invariant violation: company generation row is required',
    );
  return assertValidCompanyGenerationId(
    readRequiredDbNonEmptyString(row.generation_id, 'companies.generation_id'),
  );
};

export const readCompanyGenerationSnapshot = async (
  db: DbExecutor,
  companyId: string,
  { allowDeleteLifecycle = false }: { allowDeleteLifecycle?: boolean } = {},
): Promise<CompanyGenerationSnapshot> => {
  if (!companyId)
    throw new ApiError(400, '会社IDが不正です', 'invalid_company_id');
  const row = (
    await db.execute({
      sql: `SELECT id, generation_id, status, delete_state
          FROM companies
          WHERE id = ?
          LIMIT 1`,
      args: [companyId],
    })
  ).rows[0];
  if (!row)
    throw new ApiError(404, '会社が見つかりません', 'company_not_found');
  const deleteState = readCompanyDeleteState(row.delete_state);
  if (!allowDeleteLifecycle && deleteState !== null) {
    throw new ApiError(
      423,
      '会社削除処理が未完了です。削除を再実行するか、完了後に操作してください',
      'company_delete_in_progress',
    );
  }
  return {
    companyId: readRequiredDbNonEmptyString(row.id, 'companies.id'),
    companyGenerationId: readRequiredDbNonEmptyString(
      row.generation_id,
      'companies.generation_id',
    ),
    status: readCompanyStatus(row.status),
    deleteState,
  };
};

export const assertCompanyGenerationCurrent = async (
  db: DbExecutor,
  {
    companyId,
    expectedCompanyGenerationId,
    allowDeleteLifecycle = false,
  }: {
    companyId: string;
    expectedCompanyGenerationId: string;
    allowDeleteLifecycle?: boolean;
  },
): Promise<CompanyGenerationSnapshot> => {
  if (!expectedCompanyGenerationId) {
    throw new ApiError(
      409,
      '会社状態が変更されています。再ログインしてからやり直してください',
      'company_generation_required',
    );
  }
  const snapshot = await readCompanyGenerationSnapshot(db, companyId, {
    allowDeleteLifecycle,
  });
  if (snapshot.companyGenerationId !== expectedCompanyGenerationId) {
    throw new ApiError(
      409,
      '会社状態が変更されています。再ログインしてからやり直してください',
      'company_generation_mismatch',
    );
  }
  return snapshot;
};
