import { createClient } from '@tursodatabase/serverless/compat';
import { ApiError } from '../http';
import { openCompanyDbToken } from '../security/seal';
import { getManagementDb } from './management';
import { assertManagementSchemaReady } from './managementSchema';
import { assertCompanyAttendanceSchemaReady } from './companySchema';
import {
  readNullableDbString,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './rowValues';
import type { DbClient } from './types';

type CompanyDeleteState = 'deleting' | 'delete_failed' | null;

export type CompanyDbConfig = {
  company_id: string;
  db_name: string;
  db_url: string;
  db_auth_token_sealed: string | null;
  updated_at: number;
  company_generation_id: string;
  company_delete_state: CompanyDeleteState;
};

export type CompanyDbOptions = { expectedCompanyGenerationId?: string };

const readCompanyDeleteState = (value: unknown): CompanyDeleteState => {
  const state = readNullableDbString(value, 'companies.delete_state');
  if (state === null || state === 'deleting' || state === 'delete_failed')
    return state;
  throw new Error(
    'Database row invariant violation: companies.delete_state has an unsupported value',
  );
};

const parseCompanyDbConfig = (
  row: Record<string, unknown> | undefined,
): CompanyDbConfig | null => {
  if (!row) return null;
  return {
    company_id: readRequiredDbNonEmptyString(
      row.company_id,
      'company_databases.company_id',
    ),
    db_name: readRequiredDbNonEmptyString(
      row.db_name,
      'company_databases.db_name',
    ),
    db_url: readRequiredDbNonEmptyString(
      row.db_url,
      'company_databases.db_url',
    ),
    db_auth_token_sealed: readNullableDbString(
      row.db_auth_token_sealed,
      'company_databases.db_auth_token_sealed',
    ),
    updated_at: readRequiredDbInteger(
      row.updated_at,
      'company_databases.updated_at',
    ),
    company_generation_id: readRequiredDbNonEmptyString(
      row.company_generation_id,
      'companies.generation_id',
    ),
    company_delete_state: readCompanyDeleteState(row.company_delete_state),
  };
};

const companyClients = new Map<string, DbClient>();
const MAX_COMPANY_CLIENTS = 50;

export const getCompanyDbConfig = async (
  companyId: string,
  { expectedCompanyGenerationId = '' }: CompanyDbOptions = {},
): Promise<CompanyDbConfig> => {
  const managementDb = getManagementDb();
  await assertManagementSchemaReady(managementDb);
  const result = await managementDb.execute({
    sql: `SELECT cd.company_id, cd.db_name, cd.db_url, cd.db_auth_token_sealed, cd.updated_at,
                 c.generation_id AS company_generation_id,
                 c.delete_state AS company_delete_state
          FROM company_databases cd
          INNER JOIN companies c ON c.id = cd.company_id
          WHERE cd.company_id = ?
          LIMIT 1`,
    args: [companyId],
  });
  const row = parseCompanyDbConfig(result.rows[0]);
  if (!row)
    throw new ApiError(
      404,
      'Company database is not configured',
      'company_database_not_configured',
    );
  if (row.company_delete_state) {
    throw new ApiError(
      423,
      '会社削除処理が未完了です。削除を再実行するか、完了後に操作してください',
      'company_delete_in_progress',
    );
  }
  if (
    expectedCompanyGenerationId &&
    row.company_generation_id !== expectedCompanyGenerationId
  ) {
    throw new ApiError(
      409,
      '会社状態が変更されています。再ログインしてからやり直してください',
      'company_generation_mismatch',
    );
  }
  return row;
};

const getCompanyDbFromConfig = (config: CompanyDbConfig): DbClient => {
  const cacheKey = [
    config.company_id,
    config.db_url,
    config.updated_at,
    config.db_auth_token_sealed || '',
  ].join(':');
  const cached = companyClients.get(cacheKey);
  if (cached) {
    companyClients.delete(cacheKey);
    companyClients.set(cacheKey, cached);
    return cached;
  }

  const client = createClient({
    url: config.db_url,
    authToken: config.db_auth_token_sealed
      ? openCompanyDbToken(config.db_auth_token_sealed)
      : undefined,
  });
  companyClients.set(cacheKey, client);
  while (companyClients.size > MAX_COMPANY_CLIENTS) {
    const oldestKey = companyClients.keys().next().value;
    if (oldestKey === undefined) break;
    const oldestClient = companyClients.get(oldestKey);
    companyClients.delete(oldestKey);
    oldestClient?.close?.();
  }
  return client;
};

export const getCompanyDb = async (
  companyId: string,
  options: CompanyDbOptions = {},
): Promise<DbClient> => {
  const config = await getCompanyDbConfig(companyId, options);
  return getCompanyDbFromConfig(config);
};

export const getEnsuredCompanyDb = async (
  companyId: string,
  options: CompanyDbOptions = {},
): Promise<DbClient> => {
  const config = await getCompanyDbConfig(companyId, options);
  const db = getCompanyDbFromConfig(config);
  await assertCompanyAttendanceSchemaReady(db);
  return db;
};

export const clearCompanyDbCache = (companyId: string): void => {
  for (const key of companyClients.keys()) {
    if (key.startsWith(`${companyId}:`)) {
      const client = companyClients.get(key);
      companyClients.delete(key);
      client?.close?.();
    }
  }
};
