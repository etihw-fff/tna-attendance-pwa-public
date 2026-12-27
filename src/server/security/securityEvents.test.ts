import { createTestDbClient } from '../db/testClient';
import {
  writeAdminSecurityEvent,
  writeAdminSecurityEventBestEffort,
  writeSecurityEvent,
  writeSecurityEventBestEffort,
} from './securityEvents';

describe('security event detail serialization', () => {
  test('serializes current plain-object details', async () => {
    let capturedArgs: unknown[] | undefined;
    const execute = jest.fn(async (statement: { args?: unknown[] }) => {
      capturedArgs = statement.args;
      return { rows: [], rowsAffected: 1 };
    });
    const db = createTestDbClient({ execute });

    await writeSecurityEvent(db, {
      action: 'test.valid_details',
      details: { reason: 'ok' },
      createdAt: 456,
    });

    expect(capturedArgs?.[7]).toBe(JSON.stringify({ reason: 'ok' }));
  });

  test('guards company-scoped delivery with one conditional insert', async () => {
    const execute = jest.fn(
      async (_statement: string | { sql?: unknown; args?: unknown[] }) => ({
        rows: [],
        rowsAffected: 1,
      }),
    );
    const db = createTestDbClient({ execute });

    await writeSecurityEvent(db, {
      companyId: 'company-a',
      companyGenerationId: 'company_generation_a',
      action: 'test.company_scoped',
      createdAt: 789,
    });

    expect(execute).toHaveBeenCalledTimes(1);
    const statement = execute.mock.calls[0]?.[0];
    const sql =
      typeof statement === 'string' ? statement : String(statement?.sql || '');
    const args = typeof statement === 'string' ? undefined : statement?.args;
    expect(sql).toContain('company_generation_id');
    expect(sql).toContain('WHERE EXISTS');
    expect(sql).toContain('generation_id = ?');
    expect(sql).not.toContain('WHERE id = ?');
    expect(sql).not.toContain('created_at <= ?');
    expect(sql).toContain('delete_state IS NULL');
    expect(args).toHaveLength(10);
    expect(args?.[1]).toBe('company-a');
    expect(args?.[2]).toBe('company_generation_a');
    expect(args?.[9]).toBe('company_generation_a');
  });

  test('uses explicit company generation fields and preserves event details', async () => {
    let capturedArgs: unknown[] | undefined;
    const execute = jest.fn(async (statement: { args?: unknown[] }) => {
      capturedArgs = statement.args;
      return { rows: [], rowsAffected: 1 };
    });
    const db = createTestDbClient({ execute });

    await writeSecurityEvent(db, {
      companyId: 'company-a',
      companyGenerationId: 'company_generation_a',
      action: 'test.company_scoped_explicit',
      details: { reason: 'test' },
      createdAt: 789,
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(capturedArgs?.[2]).toBe('company_generation_a');
    expect(capturedArgs?.[7]).toBe(JSON.stringify({ reason: 'test' }));
  });

  test('rejects a required company event that cannot be stored', async () => {
    const execute = jest.fn(async () => ({ rows: [], rowsAffected: 0 }));
    const db = createTestDbClient({ execute });

    await expect(
      writeSecurityEvent(db, {
        companyId: 'company-a',
        companyGenerationId: 'company_generation_a',
        action: 'test.required_not_stored',
      }),
    ).rejects.toThrow('Required security event was not stored');
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test('rejects a required company event without generation context', async () => {
    const execute = jest.fn(async () => ({ rows: [], rowsAffected: 1 }));
    const db = createTestDbClient({ execute });

    await expect(
      writeSecurityEvent(db, {
        companyId: 'company-a',
        action: 'test.required_missing_generation',
      }),
    ).rejects.toThrow('Required security event was not stored');
    expect(execute).not.toHaveBeenCalled();
  });

  test('does not queue a same-management-db best-effort delivery failure', async () => {
    const execute = jest.fn(async () => {
      throw new Error('Management DB unavailable');
    });
    const db = createTestDbClient({ execute });
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    try {
      await expect(
        writeSecurityEventBestEffort(db, {
          action: 'test.management_failure',
          createdAt: 999,
        }),
      ).resolves.toEqual({
        stored: false,
        queued: false,
        error: 'Management DB unavailable',
      });
      expect(execute).toHaveBeenCalledTimes(1);
    } finally {
      consoleError.mockRestore();
    }
  });

  test('contains an unserializable detail inside the best-effort boundary', async () => {
    const execute = jest.fn(async () => ({ rows: [], rowsAffected: 1 }));
    const db = createTestDbClient({ execute });
    const details: Record<string, unknown> = {};
    details.self = details;
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    try {
      const result = await writeSecurityEventBestEffort(db, {
        action: 'test.serialization_failure',
        details,
      });

      expect(result).toMatchObject({ stored: false, queued: false });
      expect(result.error).toBeTruthy();
      expect(execute).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  test('reports a company-scoped event without generation context as dropped', async () => {
    const execute = jest.fn(async () => ({ rows: [], rowsAffected: 1 }));
    const db = createTestDbClient({ execute });

    await expect(
      writeSecurityEventBestEffort(db, {
        companyId: 'company-a',
        action: 'test.missing_generation',
      }),
    ).resolves.toEqual({
      stored: false,
      queued: false,
      dropped: true,
    });
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('admin security event best-effort delivery', () => {
  test('rejects a required Admin event that cannot be stored', async () => {
    const adminExecute = jest.fn(async () => ({ rows: [], rowsAffected: 0 }));
    const adminDb = createTestDbClient({ execute: adminExecute });

    await expect(
      writeAdminSecurityEvent(adminDb, {
        sessionId: 'admin-session-1',
        action: 'test.admin.required_not_stored',
      }),
    ).rejects.toThrow('Required security event was not stored');
    expect(adminExecute).toHaveBeenCalledTimes(1);
  });

  test('stores directly without processing an existing management outbox', async () => {
    const adminExecute = jest.fn(
      async (statement: string | { sql?: unknown }) => {
        const sql =
          typeof statement === 'string'
            ? statement
            : String(statement.sql || '');
        if (sql.includes('INSERT OR IGNORE INTO security_events')) {
          return { rows: [], rowsAffected: 1 };
        }
        throw new Error(`Unexpected admin security SQL: ${sql}`);
      },
    );
    const managementExecute = jest.fn(async () => {
      throw new Error('Management outbox should not be used on direct success');
    });
    const adminDb = createTestDbClient({ execute: adminExecute });
    const managementDb = createTestDbClient({ execute: managementExecute });

    const result = await writeAdminSecurityEventBestEffort(
      adminDb,
      {
        sessionId: 'admin-session-1',
        action: 'test.admin.direct',
        outcome: 'success',
        createdAt: 123,
      },
      { managementDb },
    );

    expect(result).toEqual({ stored: true, queued: false, dropped: false });
    expect(managementExecute).not.toHaveBeenCalled();
  });

  test('uses explicit company context for Admin operation events', async () => {
    let capturedArgs: unknown[] | undefined;
    const adminExecute = jest.fn(async (statement: { args?: unknown[] }) => {
      capturedArgs = statement.args;
      return { rows: [], rowsAffected: 1 };
    });
    const managementExecute = jest.fn(async () => ({
      rows: [
        {
          generation_id: 'company_generation_a',
          delete_state: null,
        },
      ],
      rowsAffected: 0,
    }));
    const adminDb = createTestDbClient({ execute: adminExecute });
    const managementDb = createTestDbClient({ execute: managementExecute });

    const result = await writeAdminSecurityEventBestEffort(
      adminDb,
      {
        sessionId: 'admin-session-1',
        companyId: 'company-a',
        companyGenerationId: 'company_generation_a',
        action: 'company.delete',
        details: { reason: 'test' },
        createdAt: 123,
      },
      { managementDb },
    );

    expect(result).toEqual({ stored: true, queued: false, dropped: false });
    expect(managementExecute).not.toHaveBeenCalled();
    expect(capturedArgs?.[2]).toBe('company-a');
    expect(capturedArgs?.[3]).toBe('company_generation_a');
    expect(capturedArgs?.[6]).toBe(JSON.stringify({ reason: 'test' }));
  });

  test('queues the same event on direct delivery failure without retrying unrelated backlog', async () => {
    const adminExecute = jest.fn(async () => {
      throw new Error('Admin DB unavailable');
    });
    const managementExecute = jest.fn(
      async (statement: string | { sql?: unknown }) => {
        const sql =
          typeof statement === 'string'
            ? statement
            : String(statement.sql || '');
        if (sql.includes('INSERT INTO event_delivery_outbox')) {
          return { rows: [], rowsAffected: 1 };
        }
        throw new Error(`Unexpected management outbox SQL: ${sql}`);
      },
    );
    const tx = {
      execute: managementExecute,
      commit: async () => {},
      rollback: async () => {},
      close: () => {},
    };
    const adminDb = createTestDbClient({ execute: adminExecute });
    const managementDb = createTestDbClient({
      execute: managementExecute,
      transaction: async () => tx,
    });

    const result = await writeAdminSecurityEventBestEffort(
      adminDb,
      {
        sessionId: 'admin-session-2',
        action: 'test.admin.queue',
        outcome: 'info',
        createdAt: 456,
      },
      { managementDb },
    );

    expect(result).toEqual({ stored: false, queued: true });
    expect(managementExecute).toHaveBeenCalledTimes(1);
    const firstStatement = managementExecute.mock.calls[0]?.[0];
    const firstSql =
      typeof firstStatement === 'string'
        ? firstStatement
        : String(firstStatement?.sql || '');
    expect(firstSql).toContain('INSERT INTO event_delivery_outbox');
  });

  test('does not attempt delivery or queueing when Admin event details cannot serialize', async () => {
    const adminExecute = jest.fn(async () => ({ rows: [], rowsAffected: 1 }));
    const managementExecute = jest.fn(async () => ({
      rows: [],
      rowsAffected: 1,
    }));
    const adminDb = createTestDbClient({ execute: adminExecute });
    const managementDb = createTestDbClient({ execute: managementExecute });
    const details: Record<string, unknown> = {};
    details.self = details;
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    try {
      const result = await writeAdminSecurityEventBestEffort(
        adminDb,
        {
          action: 'test.admin.serialization_failure',
          details,
        },
        { managementDb },
      );

      expect(result).toMatchObject({ stored: false, queued: false });
      expect(result.error).toBeTruthy();
      expect(adminExecute).not.toHaveBeenCalled();
      expect(managementExecute).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });
});
