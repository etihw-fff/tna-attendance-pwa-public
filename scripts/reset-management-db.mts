import './load-env-local.mts';
import { getManagementDb } from '../src/server/db/management';
import { assertManagementSchemaReady } from '../src/server/db/managementSchema';
import { readSchemaSql, runSqlScript } from '../src/server/db/schema';
import { assertManagementSchemaTarget } from '../src/server/db/guards';
import {
  assertResetAllowed,
  assertSafeCompanyResetTargets,
  deleteCompanyDatabasesForReset,
  readCompanyDatabasesForReset,
} from './reset-helpers.mts';
import { readManagementResetStatements } from './reset-table-statements.mts';

assertResetAllowed();

const db = getManagementDb();
await assertManagementSchemaTarget(db);
const companyDatabases = await readCompanyDatabasesForReset(db);
assertSafeCompanyResetTargets(companyDatabases);
const resetStatements = await readManagementResetStatements();
await deleteCompanyDatabasesForReset(companyDatabases);

for (const sql of resetStatements) {
  await db.execute(sql);
}

const sql = await readSchemaSql('management.sql');
await runSqlScript(db, sql);
await assertManagementSchemaReady(db);

console.log('management database reset and schema applied');
