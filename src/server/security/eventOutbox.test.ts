import { createTestDbClient } from '../db/testClient';
import { retryEventDeliveryOutbox } from './eventOutbox';

const createAdminSecurityPayload = (outcome: unknown = 'info') => ({
  id: 'admin-security-event-1',
  sessionId: 'admin-session-1',
  companyId: null,
  companyGenerationId: '',
  action: 'admin.operations.run_maintenance',
  outcome,
  detailsJson: '{"reason":"test"}',
  createdAt: 2_000_000_000_000,
});

const createAdminAuditPayload = (action: unknown = 'company.update') => ({
  id: 'admin-audit-event-1',
  sessionId: 'admin-session-1',
  action,
  targetType: 'operation',
  targetId: 'target-1',
  companyGenerationId: '',
  beforeJson: null,
  afterJson: '{"updated":true}',
  createdAt: 2_000_000_000_000,
});

describe('event outbox retry delivery', () => {
  test('delivers queued Admin security events across the DB boundary', async () => {
    const managementSqlCalls: string[] = [];
    const adminSqlCalls: string[] = [];
    const managementExecute = jest.fn(
      async (statement: string | { sql?: unknown }) => {
        const sql =
          typeof statement === 'string'
            ? statement
            : String(statement.sql || '');
        managementSqlCalls.push(sql);
        if (sql.includes('SELECT COUNT(*) AS count')) {
          return { rows: [{ count: 0 }], rowsAffected: 0 };
        }
        if (sql.includes('FROM event_delivery_outbox')) {
          return {
            rows: [
              {
                id: 'outbox-1',
                destination: 'admin_security',
                payload_json: JSON.stringify(createAdminSecurityPayload()),
              },
            ],
            rowsAffected: 0,
          };
        }
        if (sql.includes('DELETE FROM event_delivery_outbox')) {
          return { rows: [], rowsAffected: 1 };
        }
        throw new Error(`Unexpected event outbox retry SQL: ${sql}`);
      },
    );
    const adminExecute = jest.fn(
      async (statement: string | { sql?: unknown }) => {
        const sql =
          typeof statement === 'string'
            ? statement
            : String(statement.sql || '');
        adminSqlCalls.push(sql);
        if (sql.includes('INSERT OR IGNORE INTO security_events')) {
          return { rows: [], rowsAffected: 1 };
        }
        throw new Error(`Unexpected Admin delivery SQL: ${sql}`);
      },
    );
    const managementDb = createTestDbClient({ execute: managementExecute });
    const adminDb = createTestDbClient({ execute: adminExecute });

    await expect(
      retryEventDeliveryOutbox(managementDb, adminDb, { limit: 1 }),
    ).resolves.toMatchObject({ delivered: 1, failed: 0, pending: 0 });

    expect(
      adminSqlCalls.some((sql) =>
        sql.includes('INSERT OR IGNORE INTO security_events'),
      ),
    ).toBe(true);
    expect(
      managementSqlCalls.some((sql) =>
        sql.includes('INSERT OR IGNORE INTO security_events'),
      ),
    ).toBe(false);
    expect(
      managementSqlCalls.some((sql) =>
        sql.includes('DELETE FROM event_delivery_outbox'),
      ),
    ).toBe(true);
  });

  test('delivers a valid queued Admin audit event across the DB boundary', async () => {
    const managementExecute = jest.fn(
      async (statement: string | { sql?: unknown }) => {
        const sql =
          typeof statement === 'string'
            ? statement
            : String(statement.sql || '');
        if (sql.includes('SELECT COUNT(*) AS count')) {
          return { rows: [{ count: 0 }], rowsAffected: 0 };
        }
        if (sql.includes('FROM event_delivery_outbox')) {
          return {
            rows: [
              {
                id: 'outbox-admin-audit',
                destination: 'admin_audit',
                payload_json: JSON.stringify(createAdminAuditPayload()),
              },
            ],
            rowsAffected: 0,
          };
        }
        if (sql.includes('DELETE FROM event_delivery_outbox')) {
          return { rows: [], rowsAffected: 1 };
        }
        throw new Error(`Unexpected event outbox retry SQL: ${sql}`);
      },
    );
    const adminExecute = jest.fn(
      async (statement: string | { sql?: unknown }) => {
        const sql =
          typeof statement === 'string'
            ? statement
            : String(statement.sql || '');
        if (sql.includes('INSERT OR IGNORE INTO admin_audit_logs')) {
          return { rows: [], rowsAffected: 1 };
        }
        throw new Error(`Unexpected Admin delivery SQL: ${sql}`);
      },
    );
    const managementDb = createTestDbClient({ execute: managementExecute });
    const adminDb = createTestDbClient({ execute: adminExecute });

    await expect(
      retryEventDeliveryOutbox(managementDb, adminDb, { limit: 1 }),
    ).resolves.toMatchObject({ delivered: 1, failed: 0, pending: 0 });

    expect(adminExecute).toHaveBeenCalledTimes(1);
  });

  test('retains a malformed persisted Admin audit event instead of reporting delivery', async () => {
    const managementSqlCalls: string[] = [];
    const managementExecute = jest.fn(
      async (statement: string | { sql?: unknown }) => {
        const sql =
          typeof statement === 'string'
            ? statement
            : String(statement.sql || '');
        managementSqlCalls.push(sql);
        if (sql.includes('SELECT COUNT(*) AS count')) {
          return { rows: [{ count: 1 }], rowsAffected: 0 };
        }
        if (sql.includes('FROM event_delivery_outbox')) {
          return {
            rows: [
              {
                id: 'outbox-invalid-admin-audit',
                destination: 'admin_audit',
                payload_json: JSON.stringify(
                  createAdminAuditPayload({ invalid: true }),
                ),
              },
            ],
            rowsAffected: 0,
          };
        }
        if (sql.includes('UPDATE event_delivery_outbox')) {
          return { rows: [], rowsAffected: 1 };
        }
        if (sql.includes('DELETE FROM event_delivery_outbox')) {
          throw new Error(
            'Malformed event must not be deleted from the outbox',
          );
        }
        throw new Error(`Unexpected event outbox retry SQL: ${sql}`);
      },
    );
    const adminExecute = jest.fn();
    const managementDb = createTestDbClient({ execute: managementExecute });
    const adminDb = createTestDbClient({ execute: adminExecute });

    await expect(
      retryEventDeliveryOutbox(managementDb, adminDb, { limit: 1 }),
    ).resolves.toMatchObject({ delivered: 0, failed: 1, pending: 1 });

    expect(adminExecute).not.toHaveBeenCalled();
    expect(
      managementSqlCalls.some((sql) =>
        sql.includes('UPDATE event_delivery_outbox'),
      ),
    ).toBe(true);
    expect(
      managementSqlCalls.some((sql) =>
        sql.includes('DELETE FROM event_delivery_outbox'),
      ),
    ).toBe(false);
  });

  test('rejects a queued Admin security outcome outside the persisted domain', async () => {
    const managementSqlCalls: string[] = [];
    const managementExecute = jest.fn(
      async (statement: string | { sql?: unknown }) => {
        const sql =
          typeof statement === 'string'
            ? statement
            : String(statement.sql || '');
        managementSqlCalls.push(sql);
        if (sql.includes('SELECT COUNT(*) AS count')) {
          return { rows: [{ count: 1 }], rowsAffected: 0 };
        }
        if (sql.includes('FROM event_delivery_outbox')) {
          return {
            rows: [
              {
                id: 'outbox-invalid-outcome',
                destination: 'admin_security',
                payload_json: JSON.stringify(
                  createAdminSecurityPayload('unexpected'),
                ),
              },
            ],
            rowsAffected: 0,
          };
        }
        if (sql.includes('UPDATE event_delivery_outbox')) {
          return { rows: [], rowsAffected: 1 };
        }
        throw new Error(`Unexpected event outbox retry SQL: ${sql}`);
      },
    );
    const adminExecute = jest.fn();
    const managementDb = createTestDbClient({ execute: managementExecute });
    const adminDb = createTestDbClient({ execute: adminExecute });

    await expect(
      retryEventDeliveryOutbox(managementDb, adminDb, { limit: 1 }),
    ).resolves.toMatchObject({ delivered: 0, failed: 1, pending: 1 });

    expect(adminExecute).not.toHaveBeenCalled();
    expect(
      managementSqlCalls.some((sql) =>
        sql.includes('UPDATE event_delivery_outbox'),
      ),
    ).toBe(true);
  });
});
