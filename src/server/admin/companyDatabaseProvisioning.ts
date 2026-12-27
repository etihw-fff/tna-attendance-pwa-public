import { createClient } from '@tursodatabase/serverless/compat';
import { ApiError } from '../http';
import type { DbExecutor } from '../db/types';
import { createId } from '../id';
import { sealCompanyDbToken } from '../security/seal';
import { readSchemaSql, runSqlScript } from '../db/schema';
import {
  assertCompanyAttendanceSchemaReady,
  assertCompanySchemaTarget,
} from '../db/companySchema';
import { normalizeDbUrlForCompare as normalizeDbUrl } from '../db/guards';
import {
  buildCompanyDatabaseName,
  provisionCompanyDatabase,
} from '../turso/platform';
import { toUnknownRecord } from '../../utils/unknownRecord';
import {
  deleteCompanyDatabaseWithCleanupRecord,
  ensureCompanyDatabaseCleanupRecord,
} from './companyDatabaseCleanup';

export type ProvisionedCompanyDatabase = {
  dbName: string;
  dbUrl: string;
  dbAuthToken: string;
  tokenExpiresAt: number | null;
  createdTursoDbName: string;
};
type CompanyDatabaseInsertStatement = {
  sql: string;
  args: Array<string | number | bigint | boolean | null>;
};

export const createCompanyDatabaseInsertStatement = ({
  companyId,
  database,
  now,
}: {
  companyId: string;
  database: ProvisionedCompanyDatabase;
  now: number;
}): CompanyDatabaseInsertStatement => ({
  sql: `INSERT INTO company_databases (company_id, db_name, db_url, db_auth_token_sealed, token_expires_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
  args: [
    companyId,
    database.dbName,
    database.dbUrl,
    sealCompanyDbToken(database.dbAuthToken),
    database.tokenExpiresAt ?? null,
    now,
    now,
  ],
});

export type ProvisionCompanyDatabaseFn = (input: {
  db: DbExecutor;
  companyId: string;
  operation: string;
}) => Promise<ProvisionedCompanyDatabase>;

export const assertSafeCompanyDbReference = ({
  dbName,
  dbUrl,
}: {
  dbName: unknown;
  dbUrl: unknown;
}): { dbName: string; dbUrl: string } => {
  const normalizedDbName = String(dbName || '').trim();
  const normalizedDbUrl = normalizeDbUrl(dbUrl);
  if (!normalizedDbName)
    throw new ApiError(
      400,
      '会社DB名を入力してください',
      'company_db_name_required',
    );
  if (!normalizedDbUrl)
    throw new ApiError(
      400,
      '会社DB URLを入力してください',
      'company_db_url_required',
    );
  if (
    !normalizedDbUrl.startsWith('libsql://') &&
    !normalizedDbUrl.startsWith('file:')
  ) {
    throw new ApiError(
      400,
      '会社DB URLはlibsql://またはfile:で始まる必要があります',
      'invalid_company_db_url',
    );
  }

  return { dbName: normalizedDbName, dbUrl: normalizedDbUrl };
};

const assertSafeCompanyDbInput = async ({
  dbName,
  dbUrl,
  dbAuthToken,
}: {
  dbName: unknown;
  dbUrl: unknown;
  dbAuthToken?: string | null;
}): Promise<{ dbName: string; dbUrl: string }> => {
  const { dbName: normalizedDbName, dbUrl: normalizedDbUrl } =
    assertSafeCompanyDbReference({ dbName, dbUrl });

  const targetDb = createClient({
    url: normalizedDbUrl,
    authToken: dbAuthToken || undefined,
  });

  await assertCompanySchemaTarget(targetDb);
  const schema = await readSchemaSql('attendance-company.sql');
  await runSqlScript(targetDb, schema);
  await assertCompanyAttendanceSchemaReady(targetDb);

  return { dbName: normalizedDbName, dbUrl: normalizedDbUrl };
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export const logCompanyDatabaseCleanupError = ({
  event,
  companyId,
  operation,
  dbName,
  error,
}: {
  event: string;
  companyId: string;
  operation: string;
  dbName: string;
  error: unknown;
}): void => {
  console.error(
    JSON.stringify({
      event,
      companyId,
      operation,
      dbName,
      error: {
        name: error instanceof Error ? error.name : 'Error',
        message: String(error instanceof Error ? error.message : error).slice(
          0,
          500,
        ),
      },
    }),
  );
};

export const cleanupCompanyDatabaseAfterFailure = async (
  db: DbExecutor,
  {
    companyId,
    operation,
    dbName,
  }: { companyId: string; operation: string; dbName: string },
): Promise<void> => {
  try {
    await deleteCompanyDatabaseWithCleanupRecord(db, {
      companyId,
      operation,
      dbName,
    });
  } catch (error) {
    logCompanyDatabaseCleanupError({
      event: 'company_database_cleanup_record_failed',
      companyId,
      operation,
      dbName,
      error,
    });
  }
};

const assertSafeCompanyDbInputWithRetry = async (
  input: { dbName: unknown; dbUrl: unknown; dbAuthToken?: string | null },
  { retries = 1 }: { retries?: number } = {},
): Promise<{ dbName: string; dbUrl: string }> => {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      return await assertSafeCompanyDbInput(input);
    } catch (error) {
      lastError = error;
      if (attempt >= retries - 1) break;
      await sleep(600 * (attempt + 1));
    }
  }
  throw lastError;
};

export const provisionSafeCompanyDatabase = async ({
  db,
  companyId,
  operation,
}: {
  db: DbExecutor;
  companyId: string;
  operation: string;
}): Promise<ProvisionedCompanyDatabase> => {
  const requestedDbName = buildCompanyDatabaseName(createId('db'));
  let provisioned: Awaited<ReturnType<typeof provisionCompanyDatabase>> | null =
    null;
  try {
    await ensureCompanyDatabaseCleanupRecord(db, {
      companyId,
      operation,
      dbName: requestedDbName,
      now: Date.now(),
    });
    provisioned = await provisionCompanyDatabase(requestedDbName);
    const safeDb = await assertSafeCompanyDbInputWithRetry(
      {
        dbName: provisioned.dbName,
        dbUrl: provisioned.dbUrl,
        dbAuthToken: provisioned.dbAuthToken,
      },
      { retries: 5 },
    );
    return {
      dbName: safeDb.dbName,
      dbUrl: safeDb.dbUrl,
      dbAuthToken: provisioned.dbAuthToken,
      tokenExpiresAt: provisioned.tokenExpiresAt,
      createdTursoDbName: provisioned.dbName,
    };
  } catch (error) {
    const errorRecord = toUnknownRecord(error);
    const cleanupDbName =
      provisioned?.dbName || String(errorRecord.createdDbName || '');
    if (!cleanupDbName) throw error;
    await cleanupCompanyDatabaseAfterFailure(db, {
      companyId,
      operation,
      dbName: cleanupDbName,
    });
    throw error;
  }
};
