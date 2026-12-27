/** @jest-environment node */

jest.mock('../companyUsers', () => ({
  assertCompanyUserExists: jest.fn(),
}));
jest.mock('../db/company', () => ({
  getEnsuredCompanyDb: jest.fn(),
}));
jest.mock('../companyDbTransaction', () => ({
  runCompanyDbWriteTransaction: jest.fn(),
}));
jest.mock('../companyWriteLease', () => ({
  withCompanyWriteLease: jest.fn(),
}));
jest.mock('../id', () => ({
  createId: jest.fn(() => 'export_test'),
}));

import { assertCompanyUserExists } from '../companyUsers';
import { runCompanyDbWriteTransaction } from '../companyDbTransaction';
import { withCompanyWriteLease } from '../companyWriteLease';
import { getEnsuredCompanyDb } from '../db/company';
import { createTestDbClient } from '../db/testClient';
import type { AuthSessionSnapshot } from '../security/auth';
import { createHostExportLog } from './exportLogs';

const mockedAssertCompanyUserExists = jest.mocked(assertCompanyUserExists);
const mockedRunCompanyDbWriteTransaction = jest.mocked(
  runCompanyDbWriteTransaction,
);
const mockedWithCompanyWriteLease = jest.mocked(withCompanyWriteLease);
const mockedGetEnsuredCompanyDb = jest.mocked(getEnsuredCompanyDb);

const managementDb = createTestDbClient({
  execute: jest.fn(async () => ({ rows: [], rowsAffected: 0 })),
});
const companyDb = createTestDbClient({
  execute: jest.fn(async () => ({ rows: [], rowsAffected: 0 })),
});
const companyResultSet = {
  columns: [],
  columnTypes: [],
  rows: [],
  rowsAffected: 1,
  lastInsertRowid: undefined,
  toJSON: () => ({}),
};
const companyTx = {
  execute: jest.fn(async () => companyResultSet),
  batch: jest.fn(async () => [companyResultSet]),
  executeMultiple: jest.fn(async () => undefined),
  commit: jest.fn(async () => undefined),
  rollback: jest.fn(async () => undefined),
  close: jest.fn(),
  closed: false,
};

const session: AuthSessionSnapshot = {
  id: 'session-1',
  company_id: 'company-1',
  actor_type: 'host',
  actor_id: 'host-1',
  csrf_token_hash: 'csrf-hash',
  reauthenticated_at: null,
  last_seen_at: 1_700_000_000_000,
  company_generation_id: 'company_generation_1',
};

describe('createHostExportLog', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_123);
    mockedGetEnsuredCompanyDb.mockResolvedValue(companyDb);
    mockedWithCompanyWriteLease.mockImplementation(
      async (_db, _options, action) => action(),
    );
    mockedRunCompanyDbWriteTransaction.mockImplementation(
      async (_db, _companyId, callback) => callback(companyTx),
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('writes a summary export to the company database under the Host lease', async () => {
    await expect(
      createHostExportLog(managementDb, {
        companyId: 'company-1',
        period: '2026-08',
        exportType: 'summary',
        targetUserId: null,
        session,
      }),
    ).resolves.toEqual({
      id: 'export_test',
      companyId: 'company-1',
      period: '2026-08',
      exportType: 'summary',
      targetUserId: null,
      createdAt: 1_700_000_000_123,
    });

    expect(mockedAssertCompanyUserExists).not.toHaveBeenCalled();
    expect(mockedWithCompanyWriteLease).toHaveBeenCalledWith(
      managementDb,
      {
        companyId: 'company-1',
        actorType: 'host',
        actorId: 'host-1',
        sessionId: 'session-1',
        purpose: 'export-log',
      },
      expect.any(Function),
      { releaseFailureEvent: 'export_log_write_lease_release_failed' },
    );
    expect(mockedGetEnsuredCompanyDb).toHaveBeenCalledWith('company-1', {
      expectedCompanyGenerationId: 'company_generation_1',
    });
    expect(mockedRunCompanyDbWriteTransaction).toHaveBeenCalledWith(
      companyDb,
      'company-1',
      expect.any(Function),
      {
        managementDb,
        expectedCompanyGenerationId: 'company_generation_1',
      },
    );
    expect(companyTx.execute).toHaveBeenCalledWith({
      sql: expect.stringContaining('INSERT INTO export_logs'),
      args: [
        'export_test',
        '2026-08',
        'summary',
        'host-1',
        null,
        1_700_000_000_123,
      ],
    });
  });

  test('validates a records export target before writing its history', async () => {
    await createHostExportLog(managementDb, {
      companyId: 'company-1',
      period: '2026-08',
      exportType: 'records',
      targetUserId: 'user-1',
      session,
    });

    expect(mockedAssertCompanyUserExists).toHaveBeenCalledWith(managementDb, {
      companyId: 'company-1',
      userId: 'user-1',
    });
    expect(companyTx.execute).toHaveBeenCalledWith({
      sql: expect.stringContaining('INSERT INTO export_logs'),
      args: [
        'export_test',
        '2026-08',
        'records',
        'host-1',
        'user-1',
        1_700_000_000_123,
      ],
    });
  });
});
