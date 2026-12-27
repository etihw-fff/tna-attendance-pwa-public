import './load-env-local.mts';
import { getAdminDb } from '../src/server/db/admin';
import { assertAdminSchemaReady } from '../src/server/db/adminSchema';
import { readSchemaSql, runSqlScript } from '../src/server/db/schema';
import { assertAdminSchemaTarget } from '../src/server/db/guards';

const db = getAdminDb();
await assertAdminSchemaTarget(db);
const sql = await readSchemaSql('admin.sql');
await runSqlScript(db, sql);
await assertAdminSchemaReady(db);

console.log('admin schema applied');
