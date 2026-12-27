jest.mock('./db/admin', () => ({
  getAdminDb: jest.fn(),
}));

jest.mock('./db/management', () => ({
  getManagementDb: jest.fn(),
}));

jest.mock('./admin/companyDatabaseCleanup', () => ({
  CLEANUP_PROVIDER_TIMEOUT_BUDGET_MS: 16_000,
  retryPendingCompanyDatabaseCleanups: jest.fn(),
}));

jest.mock('./overtimePolicies', () => ({
  retryPendingOvertimeReconciliations: jest.fn(),
}));

jest.mock('./turso/platform', () => ({
  DB_TOKEN_ROTATE_AHEAD_MS: 7 * 24 * 60 * 60 * 1000,
  TURSO_PLATFORM_TIMEOUT_MS: 15_000,
  rotateCompanyDatabaseAuthToken: jest.fn(),
}));

jest.mock('./security/eventOutbox', () => ({
  retryEventDeliveryOutbox: jest.fn(),
}));

jest.mock('./internal/requestLog', () => ({
  recoverStaleInternalApiLogs: jest.fn(),
}));

jest.mock('./internal/companyProvisioning', () => ({
  recoverInternalCompanyOperation: jest.fn(),
}));

jest.mock('./admin/staleCompanyDeleteRecovery', () => ({
  recoverStaleCompanyDeletesGenerationBound: jest.fn(),
}));

jest.mock('./companyExportLogCleanup', () => ({
  cleanupCompanyExportLogsForMaintenance: jest.fn(),
}));

import { getAdminDb } from './db/admin';
import { getManagementDb } from './db/management';
import { createTestDbClient } from './db/testClient';
import { retryPendingCompanyDatabaseCleanups } from './admin/companyDatabaseCleanup';
import { retryPendingOvertimeReconciliations } from './overtimePolicies';
import { rotateCompanyDatabaseAuthToken } from './turso/platform';
import { retryEventDeliveryOutbox } from './security/eventOutbox';
import { recoverStaleInternalApiLogs } from './internal/requestLog';
import { recoverStaleCompanyDeletesGenerationBound } from './admin/staleCompanyDeleteRecovery';
import { cleanupCompanyExportLogsForMaintenance } from './companyExportLogCleanup';
import { runMaintenance } from './maintenance';

const FIXED_NOW = 2_000_000_000_000;

type SqlStatement = string | { sql?: unknown; args?: unknown[] };

type Harness = {
  managementSql: Array<{ sql: string; args: unknown[] }>;
  tokenRows: Array<Record<string, unknown>>;
  tokenBacklog: { expired_count: number; rotate_ahead_count: number };
};

const sqlText = (statement: SqlStatement): string =>
  typeof statement === 'string' ? statement : String(statement.sql || '');

const sqlArgs = (statement: SqlStatement): unknown[] =>
  typeof statement === 'string' ? [] : statement.args || [];

const setupDatabases = (): Harness => {
  const harness: Harness = {
    managementSql: [],
    tokenRows: [],
    tokenBacklog: { expired_count: 0, rotate_ahead_count: 0 },
  };

  const managementExecute = jest.fn(async (statement: SqlStatement) => {
    const sql = sqlText(statement);
    const args = sqlArgs(statement);
    harness.managementSql.push({ sql, args });

    if (sql.includes('SELECT company_id, db_name, token_expires_at')) {
      return { rows: harness.tokenRows, rowsAffected: 0 };
    }
    if (
      sql.includes('AS expired_count') &&
      sql.includes('AS rotate_ahead_count')
    ) {
      return { rows: [harness.tokenBacklog], rowsAffected: 0 };
    }
    if (sql.includes('SELECT COUNT(*) AS count')) {
      return { rows: [{ count: 0 }], rowsAffected: 0 };
    }
    if (sql.trimStart().startsWith('DELETE ')) {
      return { rows: [], rowsAffected: 0 };
    }
    if (sql.includes('UPDATE company_databases')) {
      return { rows: [], rowsAffected: 1 };
    }
    if (sql.includes('INSERT INTO maintenance_state')) {
      return { rows: [], rowsAffected: 1 };
    }
    throw new Error(`Unexpected management maintenance SQL: ${sql}`);
  });

  const adminExecute = jest.fn(async (statement: SqlStatement) => {
    const sql = sqlText(statement);
    if (sql.includes('SELECT COUNT(*) AS count')) {
      return { rows: [{ count: 0 }], rowsAffected: 0 };
    }
    if (sql.trimStart().startsWith('DELETE ')) {
      return { rows: [], rowsAffected: 0 };
    }
    throw new Error(`Unexpected admin maintenance SQL: ${sql}`);
  });

  jest
    .mocked(getManagementDb)
    .mockReturnValue(createTestDbClient({ execute: managementExecute }));
  jest
    .mocked(getAdminDb)
    .mockReturnValue(createTestDbClient({ execute: adminExecute }));

  return harness;
};

const setupSuccessfulWorkers = (): void => {
  jest.mocked(cleanupCompanyExportLogsForMaintenance).mockResolvedValue({
    results: [],
    skippedByBudget: 0,
    wrapped: false,
  });
  jest.mocked(recoverStaleInternalApiLogs).mockResolvedValue({
    selected: 0,
    recovered: 0,
    unknown: 0,
    failedRecovery: 0,
    skippedByBudget: 0,
    completed: true,
    updatedAt: FIXED_NOW,
  });
  jest.mocked(recoverStaleCompanyDeletesGenerationBound).mockResolvedValue({
    selected: 0,
    recovered: 0,
    superseded: 0,
    failed: 0,
    skippedByBudget: 0,
    errors: [],
  });
  jest.mocked(retryPendingOvertimeReconciliations).mockResolvedValue({
    selected: 0,
    attempted: 0,
    completed: 0,
    failed: 0,
    updatedRecordCount: 0,
    pending: 0,
    skippedByBudget: 0,
    errors: [],
  });
  jest.mocked(retryPendingCompanyDatabaseCleanups).mockResolvedValue({
    selected: 0,
    attempted: 0,
    completed: 0,
    failed: 0,
    deferred: 0,
    pending: 0,
    skippedByBudget: 0,
    results: [],
  });
  jest.mocked(retryEventDeliveryOutbox).mockResolvedValue({
    selected: 0,
    attempted: 0,
    delivered: 0,
    failed: 0,
    pending: 0,
    skippedByBudget: 0,
    errors: [],
  });
  jest.mocked(rotateCompanyDatabaseAuthToken).mockResolvedValue({
    dbAuthToken: 'rotated-token',
    tokenExpiresAt: FIXED_NOW + 30 * 24 * 60 * 60 * 1000,
  });
};

const findMaintenanceWrite = (
  harness: Harness,
  key: 'last_run' | 'last_full_success',
) => harness.managementSql.find(({ sql }) => sql.includes(`VALUES('${key}'`));

describe('maintenance orchestration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(FIXED_NOW);
    setupSuccessfulWorkers();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('records a full success only when every maintenance area is complete', async () => {
    const harness = setupDatabases();

    const result = await runMaintenance({ now: FIXED_NOW });

    expect(result).toMatchObject({
      ok: true,
      complete: true,
      status: 'success',
      failures: [],
      warnings: [],
    });
    expect(findMaintenanceWrite(harness, 'last_run')).toBeDefined();
    expect(findMaintenanceWrite(harness, 'last_full_success')).toBeDefined();
  });

  test('marks pending durable work incomplete and does not advance full success', async () => {
    const harness = setupDatabases();
    jest.mocked(retryPendingCompanyDatabaseCleanups).mockResolvedValue({
      selected: 1,
      attempted: 1,
      completed: 0,
      failed: 0,
      deferred: 1,
      pending: 1,
      skippedByBudget: 0,
      results: [],
    });

    const result = await runMaintenance({ now: FIXED_NOW });

    expect(result).toMatchObject({
      ok: false,
      complete: false,
      status: 'incomplete',
      failures: [],
      warnings: [{ area: 'company_database_cleanup_pending', count: 1 }],
    });
    expect(findMaintenanceWrite(harness, 'last_run')).toBeDefined();
    expect(findMaintenanceWrite(harness, 'last_full_success')).toBeUndefined();
  });

  test('classifies worker failures as partial failure', async () => {
    const harness = setupDatabases();
    jest.mocked(retryEventDeliveryOutbox).mockResolvedValue({
      selected: 1,
      attempted: 1,
      delivered: 0,
      failed: 1,
      pending: 1,
      skippedByBudget: 0,
      errors: [
        {
          id: 'outbox-1',
          destination: 'admin_security',
          error: 'delivery failed',
        },
      ],
    });

    const result = await runMaintenance({ now: FIXED_NOW });

    expect(result.status).toBe('partial_failure');
    expect(result.ok).toBe(false);
    expect(result.failures).toContainEqual({
      area: 'event_delivery_outbox',
      count: 1,
    });
    expect(result.warnings).toContainEqual({
      area: 'event_delivery_pending',
      count: 1,
    });
    expect(findMaintenanceWrite(harness, 'last_full_success')).toBeUndefined();
  });

  test('aggregates a token rotation failure and checkpoints the attempted mapping', async () => {
    const harness = setupDatabases();
    harness.tokenRows.push({
      company_id: 'company-a',
      db_name: 'tna-db-a',
      token_expires_at: FIXED_NOW + 60_000,
    });
    harness.tokenBacklog = {
      expired_count: 0,
      rotate_ahead_count: 1,
    };
    jest
      .mocked(rotateCompanyDatabaseAuthToken)
      .mockRejectedValue(new Error('token endpoint unavailable'));

    const result = await runMaintenance({ now: FIXED_NOW });

    expect(rotateCompanyDatabaseAuthToken).toHaveBeenCalledWith('tna-db-a');
    expect(result.tokenRotationSummary).toMatchObject({
      selected: 1,
      attempted: 1,
      succeeded: 0,
      failed: 1,
      pendingWithinRotateWindow: 1,
    });
    expect(result.failures).toContainEqual({
      area: 'company_db_token_rotation',
      count: 1,
    });
    expect(result.warnings).toContainEqual({
      area: 'company_db_token_rotation_pending',
      count: 1,
    });
    expect(
      harness.managementSql.some(
        ({ sql, args }) =>
          sql.includes('SET token_rotation_last_attempt_at = ?') &&
          args[2] === 'company-a' &&
          args[3] === 'tna-db-a' &&
          args[4] === FIXED_NOW + 60_000,
      ),
    ).toBe(true);
  });
});
