import './load-env-local.mts';
import { getAdminDb } from '../src/server/db/admin';
import { getManagementDb } from '../src/server/db/management';
import { assertAdminSchemaReady } from '../src/server/db/adminSchema';
import { readSchemaSql, runSqlScript } from '../src/server/db/schema';
import { ensureManagementSchema } from '../src/server/db/managementSchema';
import { assertAdminSchemaTarget } from '../src/server/db/guards';

const adminDb = getAdminDb();
await assertAdminSchemaTarget(adminDb);
await runSqlScript(adminDb, await readSchemaSql('admin.sql'));
await assertAdminSchemaReady(adminDb);
console.log('admin schema applied');

const managementDb = getManagementDb();
await ensureManagementSchema(managementDb);
console.log('management schema applied');
