import { cleanupCompanyExportLogsForMaintenance } from './companyExportLogCleanup';
import { createTestDbClient } from './db/testClient';

jest.mock('./db/managementSchema', () => ({
  assertManagementSchemaReady: jest.fn(async () => {}),
}));

const makeCompanyDb = () => {
  const execute = jest.fn(async () => ({ rows: [], rowsAffected: 3 }));
  const tx = {
    execute,
    commit: jest.fn(async () => {}),
    rollback: jest.fn(async () => {}),
    close: jest.fn(),
  };
  const transaction = jest.fn(async () => tx);
  return {
    db: createTestDbClient({ execute, transaction }),
    execute,
    transaction,
  };
};

const makeManagementDb = ({
  cursor = '',
  status = 'active',
  currentGenerationId = 'company_generation_a',
}: {
  cursor?: string;
  status?: 'active' | 'inactive';
  currentGenerationId?: string;
} = {}) => {
  let leaseHeld = false;
  const execute = jest.fn(
    async (statement: string | { sql?: unknown; args?: unknown[] }) => {
      const sql =
        typeof statement === 'string' ? statement : String(statement.sql || '');
      const args = typeof statement === 'string' ? [] : statement.args || [];

      if (sql.includes("WHERE key = 'export_log_cleanup_cursor'")) {
        return {
          rows: cursor ? [{ value: cursor }] : [],
          rowsAffected: 0,
        };
      }
      if (sql.includes('FROM company_databases cd')) {
        return {
          rows: [
            {
              company_id: 'company-a',
              company_generation_id: 'company_generation_a',
            },
          ],
          rowsAffected: 0,
        };
      }
      if (sql.includes('FROM companies') && sql.includes('WHERE id = ?')) {
        expect(args[0]).toBe('company-a');
        return {
          rows: [
            {
              id: 'company-a',
              generation_id: currentGenerationId,
              status,
              delete_state: null,
            },
          ],
          rowsAffected: 0,
        };
      }
      if (sql.includes('DELETE FROM company_write_leases WHERE expires_at')) {
        return { rows: [], rowsAffected: 0 };
      }
      if (sql.includes('INSERT INTO company_write_leases')) {
        leaseHeld = true;
        return { rows: [], rowsAffected: 1 };
      }
      if (sql.includes('DELETE FROM company_write_leases WHERE id = ?')) {
        leaseHeld = false;
        return { rows: [], rowsAffected: 1 };
      }
      if (sql.includes('INSERT INTO maintenance_state')) {
        return { rows: [], rowsAffected: 1 };
      }
      throw new Error(`Unexpected export cleanup SQL: ${sql}`);
    },
  );
  const tx = {
    execute,
    commit: jest.fn(async () => {}),
    rollback: jest.fn(async () => {}),
    close: jest.fn(),
  };
  const transaction = jest.fn(async () => tx);
  return {
    db: createTestDbClient({ execute, transaction }),
    execute,
    transaction,
    isLeaseHeld: () => leaseHeld,
  };
};

describe('company export cleanup cursor scan', () => {
  test('cleans the selected company generation under a write lease and advances the cursor', async () => {
    const management = makeManagementDb();
    const company = makeCompanyDb();

    const result = await cleanupCompanyExportLogsForMaintenance(management.db, {
      retentionBefore: 1000,
      now: 2000,
      deadline: Date.now() + 10_000,
      limit: 5,
      getCompanyDb: async () => {
        expect(management.isLeaseHeld()).toBe(true);
        return company.db;
      },
    });

    expect(result.results).toEqual([
      {
        companyId: 'company-a',
        deleted: 3,
        ok: true,
        source: 'scan',
      },
    ]);
    expect(result.skippedByBudget).toBe(0);
    expect(management.transaction).toHaveBeenCalledWith('write');
    expect(management.isLeaseHeld()).toBe(false);
    expect(company.transaction).toHaveBeenCalledWith('write');
    expect(company.execute).toHaveBeenCalledWith({
      sql: 'DELETE FROM export_logs WHERE created_at < ?',
      args: [1000],
    });
    expect(management.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        sql: expect.stringContaining('INSERT INTO maintenance_state'),
        args: ['company-a', 2000],
      }),
    );
  });

  test('continues retention cleanup while the company is suspended', async () => {
    const management = makeManagementDb({ status: 'inactive' });
    const company = makeCompanyDb();

    const result = await cleanupCompanyExportLogsForMaintenance(management.db, {
      retentionBefore: 1000,
      now: 2000,
      deadline: Date.now() + 10_000,
      limit: 5,
      getCompanyDb: async () => {
        expect(management.isLeaseHeld()).toBe(true);
        return company.db;
      },
    });

    expect(result.results).toEqual([
      {
        companyId: 'company-a',
        deleted: 3,
        ok: true,
        source: 'scan',
      },
    ]);
    expect(management.isLeaseHeld()).toBe(false);
    expect(company.transaction).toHaveBeenCalledWith('write');
  });

  test('treats a superseded company generation as a successful stale scan result', async () => {
    const management = makeManagementDb({
      currentGenerationId: 'company_generation_new',
    });
    const getCompanyDb = jest.fn();

    const result = await cleanupCompanyExportLogsForMaintenance(management.db, {
      retentionBefore: 1000,
      now: 2000,
      deadline: Date.now() + 10_000,
      limit: 5,
      getCompanyDb,
    });

    expect(result.results).toEqual([
      {
        companyId: 'company-a',
        deleted: 0,
        ok: true,
        stale: true,
        source: 'scan',
      },
    ]);
    expect(result.skippedByBudget).toBe(0);
    expect(getCompanyDb).not.toHaveBeenCalled();
    expect(management.isLeaseHeld()).toBe(false);
    expect(management.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        sql: expect.stringContaining('INSERT INTO maintenance_state'),
        args: ['company-a', 2000],
      }),
    );
  });

  test('reports Company DB cleanup failure, releases the lease, and still advances the scan cursor', async () => {
    const management = makeManagementDb();

    const result = await cleanupCompanyExportLogsForMaintenance(management.db, {
      retentionBefore: 1000,
      now: 2000,
      deadline: Date.now() + 10_000,
      limit: 5,
      getCompanyDb: async () => {
        expect(management.isLeaseHeld()).toBe(true);
        throw new Error('company db unavailable');
      },
    });

    expect(result.results[0]).toMatchObject({
      companyId: 'company-a',
      ok: false,
    });
    expect(management.isLeaseHeld()).toBe(false);
    expect(management.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        sql: expect.stringContaining('INSERT INTO maintenance_state'),
        args: ['company-a', 2000],
      }),
    );
  });

  test('leaves the cursor unchanged when the maintenance budget is exhausted', async () => {
    const management = makeManagementDb({ cursor: 'company-before' });
    const company = makeCompanyDb();

    const result = await cleanupCompanyExportLogsForMaintenance(management.db, {
      retentionBefore: 1000,
      now: 2000,
      deadline: Date.now(),
      limit: 5,
      getCompanyDb: async () => company.db,
    });

    expect(result.results).toEqual([]);
    expect(result.skippedByBudget).toBe(1);
    expect(management.transaction).not.toHaveBeenCalled();
    expect(company.transaction).not.toHaveBeenCalled();
    expect(
      management.execute.mock.calls.some(([statement]) =>
        String(
          typeof statement === 'string' ? statement : statement.sql || '',
        ).includes('INSERT INTO maintenance_state'),
      ),
    ).toBe(false);
  });
});
