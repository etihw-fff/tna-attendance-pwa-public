import './load-env-local.mts';
import { getAdminDb } from '../src/server/db/admin';
import { assertAdminSchemaReady } from '../src/server/db/adminSchema';
import { readSchemaSql, runSqlScript } from '../src/server/db/schema';
import { assertAdminSchemaTarget } from '../src/server/db/guards';
import { assertResetAllowed } from './reset-helpers.mts';
import { readAdminResetStatements } from './reset-table-statements.mts';

assertResetAllowed();

const db = getAdminDb();
await assertAdminSchemaTarget(db);

for (const sql of await readAdminResetStatements()) {
  await db.execute(sql);
}

const sql = await readSchemaSql('admin.sql');
await runSqlScript(db, sql);
await assertAdminSchemaReady(db);

console.log('admin database reset and schema applied');
