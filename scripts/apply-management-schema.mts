import './load-env-local.mts';
import { getManagementDb } from '../src/server/db/management';
import { ensureManagementSchema } from '../src/server/db/managementSchema';

const db = getManagementDb();
await ensureManagementSchema(db);

console.log('management schema applied');
