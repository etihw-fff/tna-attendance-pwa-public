/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient } from '../db/types';
import { deleteCompanyFromAdmin } from './companyDeletion';

const generation = 'company_generation_delete_test';

const withCompany = async (
  action: (management: DbClient, admin: DbClient) => Promise<void>,
): Promise<void> => {
  const root = path.join(tmpdir(), 'tna-delete-' + randomUUID());
  const managementFile = root + '-management.db';
  const adminFile = root + '-admin.db';
  const managementSqlite = createClient({ url: 'file:' + managementFile });
  const adminSqlite = createClient({ url: 'file:' + adminFile });
  try {
    await runSqlScript(managementSqlite, await readSchemaSql('management.sql'));
    await runSqlScript(adminSqlite, await readSchemaSql('admin.sql'));
    await managementSqlite.execute({
      sql: 'INSERT INTO companies(id, generation_id, name) VALUES(?, ?, ?)',
      args: ['company-1', generation, 'Company One'],
    });
    await managementSqlite.execute({
      sql: `INSERT INTO hosts(id, company_id, display_name, display_name_key, login_name)
            VALUES('host-1', 'company-1', 'Host', 'host', 'host01')`,
      args: [],
    });
    await managementSqlite.execute({
      sql: `INSERT INTO users(id, company_id, display_name, display_name_key, login_name)
            VALUES('user-1', 'company-1', 'User', 'user', 'user01')`,
      args: [],
    });
    await managementSqlite.execute({
      sql: `INSERT INTO sessions(id, company_id, actor_type, actor_id,
              token_hash, csrf_token_hash, expires_at)
            VALUES('session-1', 'company-1', 'host', 'host-1',
              'test-hash', 'csrf-hash', ?)`,
      args: [Date.now() + 60_000],
    });
    const management = createTestDbClient({
      execute: managementSqlite.execute.bind(managementSqlite),
      transaction: managementSqlite.transaction.bind(managementSqlite),
    });
    const admin = createTestDbClient({
      execute: adminSqlite.execute.bind(adminSqlite),
      transaction: adminSqlite.transaction.bind(adminSqlite),
    });
    await action(management, admin);
  } finally {
    managementSqlite.close();
    adminSqlite.close();
    await Promise.all(
      [managementFile, adminFile]
        .flatMap((file) => [file, file + '-wal', file + '-shm'])
        .map((file) => rm(file, { force: true })),
    );
  }
};

const deleteCompany = (
  management: DbClient,
  admin: DbClient,
  options: {
    deleteCompanyDatabaseWithCleanup?: Parameters<
      typeof deleteCompanyFromAdmin
    >[3]['deleteCompanyDatabaseWithCleanup'];
  } = {},
) =>
  deleteCompanyFromAdmin(
    management,
    'company-1',
    { confirmCompanyId: 'company-1' },
    {
      expectedCompanyGenerationId: generation,
      adminDb: admin,
      ...options,
    },
  );

describe('Admin company deletion with real management and admin SQLite', () => {
  test('removes company-owned rows and generation-scoped admin history', async () => {
    await withCompany(async (management, admin) => {
      await admin.execute({
        sql: `INSERT INTO admin_audit_logs(id, action, target_type, company_generation_id)
              VALUES('audit-1', 'company.update', 'company', ?)`,
        args: [generation],
      });
      await admin.execute({
        sql: `INSERT INTO security_events(id, action, outcome, company_generation_id)
              VALUES('event-1', 'company.update', 'success', ?)`,
        args: [generation],
      });
      await deleteCompany(management, admin);

      for (const table of ['companies', 'hosts', 'users', 'sessions']) {
        const rows = await management.execute('SELECT * FROM ' + table);
        expect(rows.rows).toHaveLength(0);
      }
      const audit = await admin.execute('SELECT * FROM admin_audit_logs');
      const events = await admin.execute('SELECT * FROM security_events');
      expect(audit.rows).toHaveLength(0);
      expect(events.rows).toHaveLength(0);
    });
  });

  test('rejects a stale company generation without changing company state', async () => {
    await withCompany(async (management, admin) => {
      await expect(
        deleteCompanyFromAdmin(
          management,
          'company-1',
          { confirmCompanyId: 'company-1' },
          {
            expectedCompanyGenerationId: 'company_generation_stale',
            adminDb: admin,
          },
        ),
      ).rejects.toMatchObject({ code: 'company_generation_mismatch' });

      const company = await management.execute(
        "SELECT status, delete_state FROM companies WHERE id='company-1'",
      );
      expect(company.rows[0]?.status).toBe('active');
      expect(company.rows[0]?.delete_state).toBeNull();
      const session = await management.execute(
        "SELECT revoked_at FROM sessions WHERE id='session-1'",
      );
      expect(session.rows[0]?.revoked_at).toBeNull();
    });
  });

  test('retains failed physical deletion as recoverable and permits retry', async () => {
    await withCompany(async (management, admin) => {
      await management.execute({
        sql: `INSERT INTO company_databases(company_id, db_name, db_url)
              VALUES('company-1', 'remote-db-1', 'libsql://remote-db-1.turso.io')`,
        args: [],
      });
      const failedDelete = jest.fn(async () => {
        throw new Error('provider_unavailable');
      });
      await expect(
        deleteCompany(management, admin, {
          deleteCompanyDatabaseWithCleanup: failedDelete,
        }),
      ).rejects.toThrow('provider_unavailable');
      expect(failedDelete).toHaveBeenCalledTimes(1);

      const preserved = await management.execute(
        "SELECT status, delete_state FROM companies WHERE id='company-1'",
      );
      expect(preserved.rows[0]?.status).toBe('inactive');
      expect(preserved.rows[0]?.delete_state).toBe('delete_failed');
      const session = await management.execute(
        "SELECT revoked_at FROM sessions WHERE id='session-1'",
      );
      expect(session.rows[0]?.revoked_at).toEqual(expect.any(Number));

      const recoveredDelete = jest.fn(async () => ({
        dbName: 'remote-db-1',
        claimed: true,
        pending: false,
        notFound: false,
      }));
      await deleteCompany(management, admin, {
        deleteCompanyDatabaseWithCleanup: recoveredDelete,
      });
      expect(recoveredDelete).toHaveBeenCalledTimes(1);
      const remaining = await management.execute(
        "SELECT id FROM companies WHERE id='company-1'",
      );
      expect(remaining.rows).toHaveLength(0);
    });
  });
});
