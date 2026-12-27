import './load-env-local.mts';
import { getManagementDb } from '../src/server/db/management';
import { assertValidCompanyId } from '../src/server/companyInput';
import { getAdminDb } from '../src/server/db/admin';
import { assertAdminSchemaReady } from '../src/server/db/adminSchema';
import { getCompanyDb, getCompanyDbConfig } from '../src/server/db/company';
import { assertCompanyAttendanceSchemaReady } from '../src/server/db/companySchema';
import { assertManagementSchemaReady } from '../src/server/db/managementSchema';
import {
  MANAGEMENT_TABLE_NAMES,
  findMatchingTables,
  readTableNames,
} from '../src/server/db/guards';

const companyIdArg = process.argv[2] || '';
let requestedCompanyId = '';
if (companyIdArg) {
  try {
    requestedCompanyId = assertValidCompanyId(companyIdArg);
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'companyIdが不正です',
    );
    process.exit(1);
  }
}
const db = getManagementDb();
const adminDb = getAdminDb();

await assertManagementSchemaReady(db);

let inspectionFailed = false;

type SqlArg = string | number | bigint | boolean | null;

const rows = async (sql: string, args: SqlArg[] = []) => {
  const result = await db.execute({ sql, args });
  return result.rows;
};

const adminRows = async (sql: string, args: SqlArg[] = []) => {
  const result = await adminDb.execute({ sql, args });
  return result.rows;
};

const print = (label: string, value: unknown): void => {
  console.log(`\n## ${label}`);
  console.log(JSON.stringify(value, null, 2));
};

const printInspectionError = (label: string, error: unknown): void => {
  inspectionFailed = true;
  print(label, {
    error: error instanceof Error ? error.message : String(error),
  });
};

const companies = await rows(
  'SELECT id, generation_id, name, status, plan_code, closing_day, time_rounding_minutes, created_at, updated_at FROM companies ORDER BY created_at ASC',
);
const companyIds = requestedCompanyId
  ? [requestedCompanyId]
  : companies.map((company) => String(company.id || ''));
print('management_db_tables', await readTableNames(db));
print('management_db.schema_readiness', { ok: true });
print('management_db.companies', companies);
print(
  'management_db.hosts',
  await rows(
    'SELECT id, company_id, display_name, login_name, is_active, created_at, updated_at FROM hosts ORDER BY created_at ASC',
  ),
);
print(
  'management_db.users',
  await rows(
    'SELECT id, company_id, display_name, login_name, is_active, pin_sealed IS NOT NULL AS has_pin_sealed, created_at, updated_at FROM users ORDER BY created_at ASC',
  ),
);
print(
  'management_db.login_names',
  await rows(
    'SELECT login_key, actor_type, actor_id, company_id FROM login_names ORDER BY login_key ASC',
  ),
);
print(
  'management_db.sessions',
  await rows(
    'SELECT id, company_id, actor_type, actor_id, expires_at, revoked_at, created_at, last_seen_at FROM sessions ORDER BY created_at ASC',
  ),
);
print(
  'management_db.company_databases',
  await rows(
    'SELECT company_id, db_name, db_url, db_auth_token_sealed IS NOT NULL AS token_stored, created_at, updated_at FROM company_databases ORDER BY created_at ASC',
  ),
);

try {
  print('admin_db_tables', await readTableNames(adminDb));
  await assertAdminSchemaReady(adminDb, { force: true });
  print('admin_db.schema_readiness', { ok: true });
  print(
    'admin_db.admin_sessions',
    await adminRows(
      'SELECT id, expires_at, revoked_at, created_at, last_seen_at FROM admin_sessions ORDER BY created_at ASC',
    ),
  );
  print(
    'admin_db.admin_settings',
    await adminRows(
      "SELECT key, CASE WHEN key = 'admin_password_hash' THEN 1 ELSE 0 END AS value_stored, updated_at FROM admin_settings ORDER BY key ASC",
    ),
  );
  print(
    'admin_db.admin_audit_logs',
    await adminRows(
      'SELECT id, session_id, action, target_type, target_id, created_at FROM admin_audit_logs ORDER BY created_at ASC LIMIT 20',
    ),
  );
} catch (error) {
  printInspectionError('admin_db', error);
}

for (const companyId of companyIds) {
  try {
    const config = await getCompanyDbConfig(companyId);
    print(`company_db_config_check ${companyId}`, {
      companyId,
      dbName: config.db_name,
      dbUrl: config.db_url,
      hasToken: Boolean(config.db_auth_token_sealed),
    });
    const companyDb = await getCompanyDb(companyId);
    const tables = await companyDb.execute({
      sql: "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      args: [],
    });
    const tableNames = tables.rows.map((row) => String(row.name || ''));
    const managementTables = findMatchingTables(
      tableNames,
      MANAGEMENT_TABLE_NAMES,
    );
    print(`company_db_tables ${companyId}`, {
      tables: tableNames,
      managementTables,
      looksLikeManagementDb: managementTables.length > 0,
    });
    await assertCompanyAttendanceSchemaReady(companyDb, { force: true });
    print(`company_db.schema_readiness ${companyId}`, { ok: true });
    const recordCount = await companyDb.execute({
      sql: 'SELECT COUNT(*) AS count FROM attendance_records',
      args: [],
    });
    print(`attendance_records ${companyId}`, recordCount.rows);
    const locks = await companyDb.execute({
      sql: 'SELECT month AS period, start_date, end_exclusive, locked_by_host_id, locked_at FROM monthly_locks ORDER BY month DESC',
      args: [],
    });
    print(`monthly_locks ${companyId}`, locks.rows);
  } catch (error) {
    printInspectionError(`company_db ${companyId}`, error);
  }
}

if (inspectionFailed) process.exitCode = 1;
