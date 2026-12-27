import type { DbClient } from './types';
import {
  ADMIN_TABLE_NAMES,
  MANAGEMENT_TABLE_NAMES,
  assertRequiredIndexes,
  assertRequiredTableDefinitions,
  findMatchingTables,
  readIndexDefinitions,
  readTableDefinitions,
  readTableNames,
} from './guards';
import { readSchemaDefinitions } from './schema';

const companySchemaReadyByDb = new WeakMap<DbClient, Promise<void>>();

export const assertCompanySchemaTarget = async (
  db: DbClient,
): Promise<void> => {
  const tables = await readTableNames(db);
  const adminTables = findMatchingTables(tables, ADMIN_TABLE_NAMES);
  const managementTables = findMatchingTables(tables, MANAGEMENT_TABLE_NAMES);
  if (adminTables.length || managementTables.length) {
    const details = [...adminTables, ...managementTables].join(', ');
    throw new Error(
      `Refusing to apply company attendance schema to a core database. Existing core tables: ${details}`,
    );
  }
};

const verifyCompanyAttendanceSchemaReady = async (
  db: DbClient,
): Promise<void> => {
  await assertCompanySchemaTarget(db);
  const schemaDefinitions = await readSchemaDefinitions(
    'attendance-company.sql',
  );
  assertRequiredTableDefinitions(
    await readTableDefinitions(db),
    schemaDefinitions.tables,
    (tableName, reason) =>
      `Company attendance schema is outdated. Recreate the company DB before serving requests. ${reason === 'invalid' ? 'Invalid' : 'Missing'} table definition ${tableName}.`,
  );
  assertRequiredIndexes(
    await readIndexDefinitions(db),
    schemaDefinitions.indexes,
    (indexName, reason) =>
      `Company attendance schema is outdated. Recreate the company DB before serving requests. ${reason === 'invalid' ? 'Invalid' : 'Missing'} index ${indexName}.`,
  );
};

export const assertCompanyAttendanceSchemaReady = async (
  db: DbClient,
  { force = false }: { force?: boolean } = {},
): Promise<void> => {
  if (!force) {
    const cached = companySchemaReadyByDb.get(db);
    if (cached) return cached;
  }

  const check = verifyCompanyAttendanceSchemaReady(db);
  companySchemaReadyByDb.set(db, check);
  try {
    await check;
  } catch (error) {
    if (companySchemaReadyByDb.get(db) === check)
      companySchemaReadyByDb.delete(db);
    throw error;
  }
};
