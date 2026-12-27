import { getOptionalEnv } from '../env';
import type { DbExecutor, DbTableDefinition } from './types';

export const ADMIN_TABLE_NAMES = [
  'admin_audit_logs',
  'admin_login_rate_limits',
  'admin_mfa',
  'admin_recovery_codes',
  'admin_sessions',
  'admin_settings',
  'security_events',
] as const;
export const MANAGEMENT_TABLE_NAMES = [
  'companies',
  'company_databases',
  'company_database_cleanups',
  'company_generation_history',
  'company_overtime_policies',
  'company_write_leases',
  'event_delivery_outbox',
  'hosts',
  'internal_api_logs',
  'login_names',
  'login_rate_limits',
  'maintenance_state',
  'overtime_reconciliation_jobs',
  'passkey_consumed_challenges',
  'passkey_credentials',
  'passkey_registration_grants',
  'security_events',
  'sessions',
  'users',
] as const;

const MANAGEMENT_TABLE_NAME_SET = new Set<string>(MANAGEMENT_TABLE_NAMES);
const SHARED_CORE_TABLE_NAMES = ADMIN_TABLE_NAMES.filter((name) =>
  MANAGEMENT_TABLE_NAME_SET.has(name),
);
const SHARED_CORE_TABLE_NAME_SET = new Set<string>(SHARED_CORE_TABLE_NAMES);
const ADMIN_ONLY_TABLE_NAMES = ADMIN_TABLE_NAMES.filter(
  (name) => !SHARED_CORE_TABLE_NAME_SET.has(name),
);
const MANAGEMENT_ONLY_TABLE_NAMES = MANAGEMENT_TABLE_NAMES.filter(
  (name) => !SHARED_CORE_TABLE_NAME_SET.has(name),
);

export const normalizeDbUrlForCompare = (value: unknown = ''): string =>
  String(value || '')
    .trim()
    .replace(/\/+$/u, '');

export const assertCoreDbUrlsAreSeparated = (): void => {
  const adminUrl = normalizeDbUrlForCompare(
    getOptionalEnv('TURSO_ADMIN_DB_URL'),
  );
  const managementUrl = normalizeDbUrlForCompare(
    getOptionalEnv('TURSO_MANAGEMENT_DB_URL'),
  );
  if (adminUrl && managementUrl && adminUrl === managementUrl) {
    throw new Error(
      'TURSO_ADMIN_DB_URL and TURSO_MANAGEMENT_DB_URL must point to different databases. Refusing to continue.',
    );
  }
};

export const readTableNames = async (db: DbExecutor): Promise<string[]> => {
  const result = await db.execute({
    sql: "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    args: [],
  });
  return result.rows.map((row) => String(row.name));
};

export const readTableDefinitions = async (
  db: DbExecutor,
): Promise<DbTableDefinition[]> => {
  const result = await db.execute({
    sql: "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    args: [],
  });
  return result.rows.map((row) => ({
    name: String(row.name || ''),
    sql: String(row.sql || ''),
  }));
};

export const readIndexDefinitions = async (
  db: DbExecutor,
): Promise<DbTableDefinition[]> => {
  const result = await db.execute({
    sql: "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name",
    args: [],
  });
  return result.rows.map((row) => ({
    name: String(row.name || ''),
    sql: String(row.sql || ''),
  }));
};

export const findMatchingTables = (
  actualTables: readonly unknown[],
  expectedTables: readonly string[],
): string[] => {
  const actual = new Set(actualTables.map((name) => String(name)));
  return expectedTables.filter((name) => actual.has(name));
};

export const assertAdminSchemaTarget = async (
  db: DbExecutor,
): Promise<void> => {
  const tables = await readTableNames(db);
  const managementOnly = findMatchingTables(
    tables,
    MANAGEMENT_ONLY_TABLE_NAMES,
  );
  if (managementOnly.length) {
    throw new Error(
      `Refusing to apply admin schema to a management database. Existing management tables: ${managementOnly.join(', ')}`,
    );
  }
};

export const assertManagementSchemaTarget = async (
  db: DbExecutor,
): Promise<void> => {
  const tables = await readTableNames(db);
  const adminOnly = findMatchingTables(tables, ADMIN_ONLY_TABLE_NAMES);
  if (adminOnly.length) {
    throw new Error(
      `Refusing to apply management schema to an admin database. Existing admin tables: ${adminOnly.join(', ')}`,
    );
  }
};

const normalizeSqlDefinition = (value: unknown): string => {
  const literals: string[] = [];
  const tokenized = String(value || '').replace(
    /'(?:''|[^'])*'/gu,
    (literal) => {
      const index = literals.push(literal) - 1;
      return `\0${index}\0`;
    },
  );
  const normalized = tokenized
    .replace(/\bIF\s+NOT\s+EXISTS\b/giu, '')
    .replace(/\s+/gu, ' ')
    .replace(/\s*([(),=<>+*-])\s*/gu, '$1')
    .trim()
    .toLowerCase();
  return normalized.replace(/\0(\d+)\0/gu, (_match, index: string) => {
    return literals[Number(index)] || '';
  });
};

export const assertRequiredTableDefinitions = (
  actualDefinitions: readonly DbTableDefinition[],
  requiredDefinitions: Readonly<Record<string, string>>,
  message: (tableName: string, reason: 'missing' | 'invalid') => string,
): void => {
  const actual = new Map(
    actualDefinitions.map((definition) => [
      definition.name,
      normalizeSqlDefinition(definition.sql),
    ]),
  );
  for (const [tableName, requiredSql] of Object.entries(requiredDefinitions)) {
    const actualSql = actual.get(tableName);
    if (!actualSql) throw new Error(message(tableName, 'missing'));
    if (actualSql !== normalizeSqlDefinition(requiredSql)) {
      throw new Error(message(tableName, 'invalid'));
    }
  }
};

export const assertRequiredIndexes = (
  actualDefinitions: readonly DbTableDefinition[],
  requiredDefinitions: Readonly<Record<string, string>>,
  message: (indexName: string, reason: 'missing' | 'invalid') => string,
): void => {
  const actual = new Map(
    actualDefinitions.map((definition) => [
      definition.name,
      normalizeSqlDefinition(definition.sql),
    ]),
  );
  for (const [indexName, requiredSql] of Object.entries(requiredDefinitions)) {
    const actualSql = actual.get(indexName);
    if (!actualSql) throw new Error(message(indexName, 'missing'));
    if (actualSql !== normalizeSqlDefinition(requiredSql)) {
      throw new Error(message(indexName, 'invalid'));
    }
  }
};
