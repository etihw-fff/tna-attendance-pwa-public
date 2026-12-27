import type { DbExecutor } from '../src/server/db/types';
import { readSchemaDefinitions } from '../src/server/db/schema';
import {
  normalizeDbUrlForCompare,
  readTableNames,
} from '../src/server/db/guards';
import { deleteTursoDatabase } from '../src/server/turso/platform';

type CompanyDatabaseTarget = {
  dbName: string;
  dbUrl: string;
};

export const assertResetAllowed = (): void => {
  if (process.env.ALLOW_DB_RESET === '1') return;
  console.error(
    'Refusing destructive DB reset. Set ALLOW_DB_RESET=1 for test DB reset.',
  );
  process.exit(1);
};

const canTreatMissingCompanyMappingsAsEmpty = async (
  db: DbExecutor,
): Promise<boolean> => {
  const existingTables = new Set(await readTableNames(db));
  if (existingTables.has('company_databases')) return false;

  const schema = await readSchemaDefinitions('management.sql');
  return Object.keys(schema.tables).every(
    (tableName) => !existingTables.has(tableName),
  );
};

export const readCompanyDatabasesForReset = async (
  db: DbExecutor,
): Promise<CompanyDatabaseTarget[]> => {
  if (await canTreatMissingCompanyMappingsAsEmpty(db)) return [];

  const result = await db.execute({
    sql: 'SELECT db_name, db_url FROM company_databases ORDER BY created_at ASC',
    args: [],
  });
  const seen = new Set<string>();
  const companyDatabases: CompanyDatabaseTarget[] = [];
  for (const row of result.rows) {
    const dbName = String(row.db_name || '').trim();
    const dbUrl = normalizeDbUrlForCompare(row.db_url || '');
    if (!dbName)
      throw new Error('Company DB mapping contains an empty db_name.');
    if (!dbUrl.startsWith('libsql://')) {
      throw new Error(
        `Company DB mapping for ${dbName} does not contain a libsql:// db_url.`,
      );
    }
    const key = `${dbName}\n${dbUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    companyDatabases.push({ dbName, dbUrl });
  }
  return companyDatabases;
};

export const assertSafeCompanyResetTargets = (
  companyDatabases: readonly CompanyDatabaseTarget[],
): void => {
  const adminUrl = normalizeDbUrlForCompare(
    process.env.TURSO_ADMIN_DB_URL || '',
  );
  const managementUrl = normalizeDbUrlForCompare(
    process.env.TURSO_MANAGEMENT_DB_URL || '',
  );
  for (const companyDb of companyDatabases) {
    if (!companyDb.dbName.startsWith('tna-')) {
      throw new Error(
        `Refusing to delete an unmanaged-looking company database: ${companyDb.dbName}`,
      );
    }
    if (adminUrl && companyDb.dbUrl === adminUrl) {
      throw new Error(
        `Refusing to delete admin DB as a company database: ${companyDb.dbName}`,
      );
    }
    if (managementUrl && companyDb.dbUrl === managementUrl) {
      throw new Error(
        `Refusing to delete management DB as a company database: ${companyDb.dbName}`,
      );
    }
  }
};

export const deleteCompanyDatabasesForReset = async (
  companyDatabases: readonly CompanyDatabaseTarget[],
): Promise<void> => {
  assertSafeCompanyResetTargets(companyDatabases);
  for (const companyDb of companyDatabases) {
    await deleteTursoDatabase(companyDb.dbName);
    console.log(`company database deleted: ${companyDb.dbName}`);
  }
};
