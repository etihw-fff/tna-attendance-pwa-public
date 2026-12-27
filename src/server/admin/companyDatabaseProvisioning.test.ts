jest.mock('@tursodatabase/serverless/compat', () => {
  const client = { execute: jest.fn() };
  return { createClient: jest.fn(() => client) };
});
jest.mock('../id', () => ({
  createId: jest.fn(() => 'db-generated'),
}));
jest.mock('../db/schema', () => ({
  readSchemaSql: jest.fn(),
  runSqlScript: jest.fn(),
}));
jest.mock('../db/companySchema', () => ({
  assertCompanyAttendanceSchemaReady: jest.fn(),
  assertCompanySchemaTarget: jest.fn(),
}));
jest.mock('../turso/platform', () => ({
  buildCompanyDatabaseName: jest.fn(() => 'tna-generated'),
  provisionCompanyDatabase: jest.fn(),
}));
jest.mock('./companyDatabaseCleanup', () => ({
  deleteCompanyDatabaseWithCleanupRecord: jest.fn(),
  ensureCompanyDatabaseCleanupRecord: jest.fn(),
}));

import { createClient } from '@tursodatabase/serverless/compat';
import { readSchemaSql, runSqlScript } from '../db/schema';
import {
  assertCompanyAttendanceSchemaReady,
  assertCompanySchemaTarget,
} from '../db/companySchema';
import { provisionCompanyDatabase } from '../turso/platform';
import {
  deleteCompanyDatabaseWithCleanupRecord,
  ensureCompanyDatabaseCleanupRecord,
} from './companyDatabaseCleanup';
import { provisionSafeCompanyDatabase } from './companyDatabaseProvisioning';
import type { DbExecutor } from '../db/types';

const managementDb: DbExecutor = { execute: jest.fn() };
const targetDb = createClient({ url: 'file:company-provisioning-test' });

const provisionedDatabase = {
  dbName: 'tna-generated',
  dbUrl: 'libsql://tna-generated.example.turso.io',
  dbAuthToken: 'company-db-token',
  tokenExpiresAt: 9_000,
};

const provision = () =>
  provisionSafeCompanyDatabase({
    db: managementDb,
    companyId: 'company-1',
    operation: 'company.create.rollback',
  });

describe('company database provisioning safety', () => {
  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    jest
      .mocked(readSchemaSql)
      .mockResolvedValue('CREATE TABLE example(id TEXT);');
    jest.mocked(runSqlScript).mockResolvedValue();
    jest.mocked(assertCompanySchemaTarget).mockResolvedValue();
    jest.mocked(assertCompanyAttendanceSchemaReady).mockResolvedValue();
    jest
      .mocked(provisionCompanyDatabase)
      .mockResolvedValue(provisionedDatabase);
    jest.mocked(ensureCompanyDatabaseCleanupRecord).mockResolvedValue();
    jest.mocked(deleteCompanyDatabaseWithCleanupRecord).mockResolvedValue({
      dbName: 'tna-generated',
      claimed: true,
      pending: false,
      notFound: false,
    });
  });

  test('checks the target before applying the attendance schema', async () => {
    await expect(provision()).resolves.toMatchObject({
      dbName: 'tna-generated',
      dbUrl: provisionedDatabase.dbUrl,
    });

    expect(assertCompanySchemaTarget).toHaveBeenCalledWith(targetDb);
    expect(readSchemaSql).toHaveBeenCalledWith('attendance-company.sql');
    expect(runSqlScript).toHaveBeenCalledTimes(1);
    expect(
      jest.mocked(assertCompanySchemaTarget).mock.invocationCallOrder[0],
    ).toBeLessThan(jest.mocked(readSchemaSql).mock.invocationCallOrder[0]);
    expect(
      jest.mocked(assertCompanySchemaTarget).mock.invocationCallOrder[0],
    ).toBeLessThan(jest.mocked(runSqlScript).mock.invocationCallOrder[0]);
  });

  test('never writes the schema when the target is a core database', async () => {
    jest.useFakeTimers();
    const unsafeTargetError = new Error('unsafe core database');
    jest.mocked(assertCompanySchemaTarget).mockRejectedValue(unsafeTargetError);

    const rejection = expect(provision()).rejects.toBe(unsafeTargetError);
    await jest.runAllTimersAsync();
    await rejection;

    expect(runSqlScript).not.toHaveBeenCalled();
    expect(deleteCompanyDatabaseWithCleanupRecord).toHaveBeenCalledWith(
      managementDb,
      expect.objectContaining({
        companyId: 'company-1',
        operation: 'company.create.rollback',
        dbName: 'tna-generated',
      }),
    );
  });

  test('preserves readiness failures instead of converting them to a client schema error', async () => {
    jest.useFakeTimers();
    const readinessError = new Error('database connection lost');
    jest
      .mocked(assertCompanyAttendanceSchemaReady)
      .mockRejectedValue(readinessError);

    const rejection = expect(provision()).rejects.toBe(readinessError);
    await jest.runAllTimersAsync();
    await rejection;

    expect(assertCompanyAttendanceSchemaReady).toHaveBeenCalledTimes(5);
    expect(deleteCompanyDatabaseWithCleanupRecord).toHaveBeenCalledWith(
      managementDb,
      expect.objectContaining({ dbName: 'tna-generated' }),
    );
  });
});
