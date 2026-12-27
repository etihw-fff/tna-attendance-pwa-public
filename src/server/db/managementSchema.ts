import type { DbExecutor } from './types';
import {
  assertManagementSchemaTarget,
  assertRequiredIndexes,
  assertRequiredTableDefinitions,
  readIndexDefinitions,
  readTableDefinitions,
} from './guards';
import { readSchemaDefinitions, readSchemaSql, runSqlScript } from './schema';

let managementSchemaEnsured = false;
const managementSchemaReadyByDb = new WeakMap<DbExecutor, Promise<void>>();

export const ensureManagementSchema = async (db: DbExecutor): Promise<void> => {
  if (managementSchemaEnsured) return;
  await assertManagementSchemaTarget(db);
  await runSqlScript(db, await readSchemaSql('management.sql'));
  await assertManagementSchemaReady(db);
  managementSchemaEnsured = true;
};

const verifyManagementSchemaReady = async (db: DbExecutor): Promise<void> => {
  await assertManagementSchemaTarget(db);
  const schemaDefinitions = await readSchemaDefinitions('management.sql');
  assertRequiredTableDefinitions(
    await readTableDefinitions(db),
    schemaDefinitions.tables,
    (tableName, reason) =>
      `Management schema is outdated. Reset or recreate the management DB before serving requests. For disposable test data, run ALLOW_DB_RESET=1 npm run db:reset:management or ALLOW_DB_RESET=1 npm run db:reset:all, then run npm run admin:set-password. ${reason === 'invalid' ? 'Invalid' : 'Missing'} table definition ${tableName}.`,
  );
  assertRequiredIndexes(
    await readIndexDefinitions(db),
    schemaDefinitions.indexes,
    (indexName, reason) =>
      `Management schema is outdated. Reset or recreate the management DB before serving requests. For disposable test data, run ALLOW_DB_RESET=1 npm run db:reset:management or ALLOW_DB_RESET=1 npm run db:reset:all, then run npm run admin:set-password. ${reason === 'invalid' ? 'Invalid' : 'Missing'} index ${indexName}.`,
  );
};

export const assertManagementSchemaReady = async (
  db: DbExecutor,
  { force = false }: { force?: boolean } = {},
): Promise<void> => {
  if (!force) {
    const cached = managementSchemaReadyByDb.get(db);
    if (cached) return cached;
  }

  const check = verifyManagementSchemaReady(db);
  managementSchemaReadyByDb.set(db, check);
  try {
    await check;
  } catch (error) {
    if (managementSchemaReadyByDb.get(db) === check)
      managementSchemaReadyByDb.delete(db);
    throw error;
  }
};
