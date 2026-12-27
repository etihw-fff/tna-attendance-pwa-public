/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient } from '../db/types';
import { createCompanyFromAdmin } from './companies';

jest.setTimeout(60_000);

const originalSecret = process.env.APP_SECRET;
const originalVersion = process.env.APP_SECRET_VERSION;
const originalPrevious = process.env.APP_SECRET_PREVIOUS_JSON;

const withManagementDb = async (action: (db: DbClient) => Promise<void>) => {
  process.env.APP_SECRET = 'tna-create-company-secret-aaaaaaaaaaaaaaaaaaaaa';
  process.env.APP_SECRET_VERSION = 'v2';
  process.env.APP_SECRET_PREVIOUS_JSON = '';
  const file = path.join(
    tmpdir(),
    'tna-create-company-' + randomUUID() + '.db',
  );
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('management.sql'));
    const db = createTestDbClient({
      execute: sqlite.execute.bind(sqlite),
      transaction: sqlite.transaction.bind(sqlite),
    });
    await action(db);
  } finally {
    sqlite.close();
    await Promise.all(
      [file, file + '-wal', file + '-shm'].map((name) =>
        rm(name, { force: true }),
      ),
    );
    if (originalSecret === undefined) delete process.env.APP_SECRET;
    else process.env.APP_SECRET = originalSecret;
    if (originalVersion === undefined) delete process.env.APP_SECRET_VERSION;
    else process.env.APP_SECRET_VERSION = originalVersion;
    if (originalPrevious === undefined) {
      delete process.env.APP_SECRET_PREVIOUS_JSON;
    } else {
      process.env.APP_SECRET_PREVIOUS_JSON = originalPrevious;
    }
  }
};

const companyInput = {
  companyId: 'company-1',
  name: 'Company One',
  hosts: [{ displayName: 'Owner', loginName: 'owner01', pin: '1234' }],
};
const database = {
  dbName: 'test-company-db',
  dbUrl: 'libsql://test-company-db.turso.io',
  dbAuthToken: 'test-auth-token',
  tokenExpiresAt: null,
  createdTursoDbName: 'test-company-db',
};

describe('Admin company creation on real SQLite', () => {
  test('persists company, host and database ownership', async () => {
    await withManagementDb(async (db) => {
      const provision = jest.fn(async () => database);
      const created = await createCompanyFromAdmin(db, companyInput, {
        provisionCompanyDatabaseForCreate: provision,
      });
      expect(created.id).toBe('company-1');
      expect(created.hosts).toHaveLength(1);
      expect(created.database?.dbName).toBe(database.dbName);

      const hosts = await db.execute(
        "SELECT id FROM hosts WHERE company_id='company-1'",
      );
      const owner = await db.execute(
        "SELECT actor_type, actor_id FROM login_names WHERE login_key='owner01'",
      );
      expect(hosts.rows).toHaveLength(1);
      expect(owner.rows[0]?.actor_type).toBe('host');
      expect(owner.rows[0]?.actor_id).toBe(hosts.rows[0]?.id);

      await expect(
        createCompanyFromAdmin(db, companyInput, {
          provisionCompanyDatabaseForCreate: provision,
        }),
      ).rejects.toMatchObject({ code: 'company_id_exists' });
      expect(provision).toHaveBeenCalledTimes(1);
    });
  });

  test('provider failure leaves no partial company or host rows', async () => {
    await withManagementDb(async (db) => {
      const unavailable = jest.fn(async () => {
        throw new Error('provider_unavailable');
      });
      await expect(
        createCompanyFromAdmin(db, companyInput, {
          provisionCompanyDatabaseForCreate: unavailable,
        }),
      ).rejects.toThrow('provider_unavailable');
      const companies = await db.execute('SELECT id FROM companies');
      const hosts = await db.execute('SELECT id FROM hosts');
      expect(companies.rows).toHaveLength(0);
      expect(hosts.rows).toHaveLength(0);
    });
  });
});
