import './load-env-local.mts';
import type { DbExecutor } from '../src/server/db/types';
import { getAdminDb } from '../src/server/db/admin';
import { getManagementDb } from '../src/server/db/management';
import { assertAdminSchemaReady } from '../src/server/db/adminSchema';
import { assertManagementSchemaReady } from '../src/server/db/managementSchema';
import { readSchemaSql, runSqlScript } from '../src/server/db/schema';
import {
  assertAdminSchemaTarget,
  assertManagementSchemaTarget,
} from '../src/server/db/guards';
import {
  assertResetAllowed,
  assertSafeCompanyResetTargets,
  deleteCompanyDatabasesForReset,
  readCompanyDatabasesForReset,
} from './reset-helpers.mts';
import {
  readAdminResetStatements,
  readManagementResetStatements,
} from './reset-table-statements.mts';

assertResetAllowed();

const run = async (
  db: DbExecutor,
  statements: readonly string[],
): Promise<void> => {
  for (const sql of statements) await db.execute(sql);
};

const adminDb = getAdminDb();
const managementDb = getManagementDb();
await assertAdminSchemaTarget(adminDb);
await assertManagementSchemaTarget(managementDb);
const companyDatabases = await readCompanyDatabasesForReset(managementDb);
assertSafeCompanyResetTargets(companyDatabases);
const [adminResetStatements, managementResetStatements] = await Promise.all([
  readAdminResetStatements(),
  readManagementResetStatements(),
]);

await run(adminDb, adminResetStatements);
await runSqlScript(adminDb, await readSchemaSql('admin.sql'));
await assertAdminSchemaReady(adminDb);
console.log('admin database reset and schema applied');

await deleteCompanyDatabasesForReset(companyDatabases);
await run(managementDb, managementResetStatements);
await runSqlScript(managementDb, await readSchemaSql('management.sql'));
await assertManagementSchemaReady(managementDb);
console.log('management database reset and schema applied');
