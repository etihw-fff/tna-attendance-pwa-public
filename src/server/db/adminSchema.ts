import type { DbExecutor } from './types';
import {
  assertAdminSchemaTarget,
  assertRequiredIndexes,
  assertRequiredTableDefinitions,
  readIndexDefinitions,
  readTableDefinitions,
} from './guards';
import { readSchemaDefinitions } from './schema';

const adminSchemaReadyByDb = new WeakMap<DbExecutor, Promise<void>>();

const verifyAdminSchemaReady = async (db: DbExecutor): Promise<void> => {
  await assertAdminSchemaTarget(db);
  const schemaDefinitions = await readSchemaDefinitions('admin.sql');
  assertRequiredTableDefinitions(
    await readTableDefinitions(db),
    schemaDefinitions.tables,
    (tableName, reason) =>
      `Admin schema is outdated. Reset or recreate the admin DB before serving requests. For disposable test data, run ALLOW_DB_RESET=1 npm run db:reset:admin or ALLOW_DB_RESET=1 npm run db:reset:all, then run npm run admin:set-password. ${reason === 'invalid' ? 'Invalid' : 'Missing'} table definition ${tableName}.`,
  );
  assertRequiredIndexes(
    await readIndexDefinitions(db),
    schemaDefinitions.indexes,
    (indexName, reason) =>
      `Admin schema is outdated. Reset or recreate the admin DB before serving requests. For disposable test data, run ALLOW_DB_RESET=1 npm run db:reset:admin or ALLOW_DB_RESET=1 npm run db:reset:all, then run npm run admin:set-password. ${reason === 'invalid' ? 'Invalid' : 'Missing'} index ${indexName}.`,
  );
};

export const assertAdminSchemaReady = async (
  db: DbExecutor,
  { force = false }: { force?: boolean } = {},
): Promise<void> => {
  if (!force) {
    const cached = adminSchemaReadyByDb.get(db);
    if (cached) return cached;
  }

  const check = verifyAdminSchemaReady(db);
  adminSchemaReadyByDb.set(db, check);
  try {
    await check;
  } catch (error) {
    if (adminSchemaReadyByDb.get(db) === check) adminSchemaReadyByDb.delete(db);
    throw error;
  }
};
