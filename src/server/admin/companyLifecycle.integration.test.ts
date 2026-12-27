/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { createTestDbClient } from '../db/testClient';
import { readSchemaSql, runSqlScript } from '../db/schema';
import type { DbClient } from '../db/types';
import type { AuthSessionSnapshot } from '../security/auth';
import { updateHostCompanySettings } from '../host/settings';
import { reactivateCompany, suspendCompany } from './companyLifecycle';
import { replaceCompanyFromInternal } from './companyReplacement';
import type { OperationContext } from './companyMutationSupport';

jest.setTimeout(60_000);

const generation = 'company_generation_lifecycle_test';
const originalSecret = process.env.APP_SECRET;
const originalVersion = process.env.APP_SECRET_VERSION;
const originalPrevious = process.env.APP_SECRET_PREVIOUS_JSON;

const withCompany = async (
  action: (db: DbClient, session: AuthSessionSnapshot) => Promise<void>,
): Promise<void> => {
  process.env.APP_SECRET = 'tna-lifecycle-test-secret-aaaaaaaaaaaaaaaaaaaa';
  process.env.APP_SECRET_VERSION = 'v2';
  process.env.APP_SECRET_PREVIOUS_JSON = '';
  const file = path.join(tmpdir(), 'tna-lifecycle-' + randomUUID() + '.db');
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('management.sql'));
    await sqlite.execute({
      sql: [
        'INSERT INTO companies(id, generation_id, name, billing_email)',
        'VALUES(?, ?, ?, ?)',
      ].join(' '),
      args: ['company-1', generation, 'Original', 'owner@example.com'],
    });
    await sqlite.execute({
      sql: [
        'INSERT INTO hosts(id, company_id, display_name,',
        'display_name_key, login_name, pin_hash)',
        'VALUES(?, ?, ?, ?, ?, ?)',
      ].join(' '),
      args: [
        'host-1',
        'company-1',
        'Owner',
        'owner',
        'owner01',
        'original-pin-hash',
      ],
    });
    await sqlite.execute({
      sql: [
        'INSERT INTO users(id, company_id, display_name,',
        'display_name_key, login_name)',
        'VALUES(?, ?, ?, ?, ?)',
      ].join(' '),
      args: ['user-1', 'company-1', 'User', 'user', 'user01'],
    });
    for (const [loginKey, actorType, actorId] of [
      ['owner01', 'host', 'host-1'],
      ['user01', 'user', 'user-1'],
    ]) {
      await sqlite.execute({
        sql: [
          'INSERT INTO login_names(login_key, actor_type,',
          'actor_id, company_id) VALUES(?, ?, ?, ?)',
        ].join(' '),
        args: [loginKey, actorType, actorId, 'company-1'],
      });
    }
    await sqlite.execute({
      sql: [
        'INSERT INTO company_databases(company_id, db_name, db_url)',
        'VALUES(?, ?, ?)',
      ].join(' '),
      args: ['company-1', 'old-company-db', 'file:old-company.db'],
    });
    await sqlite.execute({
      sql: [
        'INSERT INTO sessions(id, company_id, actor_type, actor_id,',
        'token_hash, csrf_token_hash, expires_at)',
        'VALUES(?, ?, ?, ?, ?, ?, ?)',
      ].join(' '),
      args: [
        'session-1',
        'company-1',
        'host',
        'host-1',
        'token-1',
        'csrf-1',
        Date.now() + 60_000,
      ],
    });
    const db = createTestDbClient({
      execute: sqlite.execute.bind(sqlite),
      transaction: sqlite.transaction.bind(sqlite),
    });
    const session: AuthSessionSnapshot = {
      id: 'session-1',
      company_id: 'company-1',
      company_generation_id: generation,
      actor_type: 'host',
      actor_id: 'host-1',
      csrf_token_hash: 'csrf-1',
      reauthenticated_at: null,
      last_seen_at: Date.now(),
    };
    await action(db, session);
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

const replacementInput = (companyId: string) => ({
  companyId,
  companyName: 'Replacement',
  billingEmail: 'owner@example.com',
  settings: {
    planCode: 'small',
    closingDayEnabled: true,
    closingDay: 25,
    timeRoundingEnabled: false,
    timeRoundingMinutes: 1,
    overtimeEnabled: false,
    overtimeStartTime: '22:00',
  },
  initialHost: {
    displayName: 'New Owner',
    loginName: 'newowner01',
    pin: '1234',
  },
});

const provisionReplacement = jest.fn(async () => ({
  dbName: 'new-company-db',
  dbUrl: 'file:new-company.db',
  dbAuthToken: 'test-token',
  tokenExpiresAt: null,
  createdTursoDbName: 'new-company-db',
}));

const operationContext = (): OperationContext => {
  let currentGenerationId = generation;
  return {
    get companyGenerationId() {
      return currentGenerationId;
    },
    setCompanyGenerationId: (next) => {
      currentGenerationId = next;
    },
    createAppliedCheckpointStatement: () => ({
      sql: 'SELECT 1',
      args: [],
    }),
    createSecurityEventStatement: () => ({
      sql: 'SELECT 1',
      args: [],
    }),
  };
};

describe('Company lifecycle persistence in real SQLite', () => {
  test('suspension revokes sessions and rotates PIN', async () => {
    await withCompany(async (db) => {
      const suspended = await suspendCompany(db, 'company-1', {
        expectedCompanyGenerationId: generation,
        requireExpectedCompanyGenerationId: true,
      });
      expect(suspended).toMatchObject({ after: { status: 'inactive' } });
      const revoked = await db.execute('SELECT revoked_at FROM sessions');
      expect(revoked.rows[0]?.revoked_at).toEqual(expect.any(Number));
      const reactivated = await reactivateCompany(db, 'company-1', {
        expectedCompanyGenerationId: generation,
        requireExpectedCompanyGenerationId: true,
        hostPin: '4321',
      });
      expect(reactivated).toMatchObject({ after: { status: 'active' } });
      const host = await db.execute(
        "SELECT pin_hash FROM hosts WHERE id='host-1'",
      );
      expect(host.rows).toHaveLength(1);
      expect(host.rows[0]?.pin_hash).toEqual(expect.any(String));
      expect(host.rows[0]?.pin_hash).not.toBe('original-pin-hash');
      const sessionsAfter = await db.execute('SELECT revoked_at FROM sessions');
      expect(sessionsAfter.rows[0]?.revoked_at).toEqual(expect.any(Number));
    });
  });

  test('rejects stale company generation on suspend', async () => {
    await withCompany(async (db) => {
      await expect(
        suspendCompany(db, 'company-1', {
          expectedCompanyGenerationId: 'company_generation_stale',
          requireExpectedCompanyGenerationId: true,
        }),
      ).rejects.toMatchObject({ code: 'company_generation_mismatch' });
      const status = await db.execute('SELECT status FROM companies');
      expect(status.rows[0]?.status).toBe('active');
    });
  });

  test.each(['company-1', 'company-2'])(
    'replacement with ID %s removes prior credentials and sessions',
    async (nextId) => {
      await withCompany(async (db) => {
        await suspendCompany(db, 'company-1');
        const context = operationContext();
        const result = await replaceCompanyFromInternal(
          db,
          'company-1',
          replacementInput(nextId),
          {
            operationContext: context,
            provisionCompanyDatabaseForReplace: provisionReplacement,
          },
        );
        expect(result.id).toBe(nextId);
        expect(result.status).toBe('active');
        expect(result.generationId).not.toBe(generation);
        expect(context.companyGenerationId).toBe(result.generationId);

        const owners = await db.execute(
          'SELECT login_key, actor_type FROM login_names',
        );
        expect(owners.rows).toHaveLength(1);
        expect(owners.rows[0]?.login_key).toBe('newowner01');
        const oldHosts = await db.execute(
          "SELECT id FROM hosts WHERE id='host-1'",
        );
        const oldUsers = await db.execute(
          "SELECT id FROM users WHERE id='user-1'",
        );
        expect(oldHosts.rows).toHaveLength(0);
        expect(oldUsers.rows).toHaveLength(0);
        const sessions = await db.execute('SELECT id FROM sessions');
        expect(sessions.rows).toHaveLength(0);
        const mappings = await db.execute(
          'SELECT company_id, db_name FROM company_databases',
        );
        expect(mappings.rows).toHaveLength(1);
        expect(mappings.rows[0]?.company_id).toBe(nextId);
        expect(mappings.rows[0]?.db_name).toBe('new-company-db');
        const stale = await db.execute(
          'SELECT id FROM companies WHERE generation_id = ?',
          [generation],
        );
        expect(stale.rows).toHaveLength(0);
      });
    },
  );

  test('provider failure preserves the replacement source', async () => {
    await withCompany(async (db) => {
      await suspendCompany(db, 'company-1');
      const unavailable = jest.fn(async () => {
        throw new Error('provider_unavailable');
      });
      await expect(
        replaceCompanyFromInternal(
          db,
          'company-1',
          replacementInput('company-2'),
          {
            operationContext: operationContext(),
            provisionCompanyDatabaseForReplace: unavailable,
          },
        ),
      ).rejects.toThrow('provider_unavailable');
      const rows = await db.execute(
        'SELECT id, status, generation_id FROM companies',
      );
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0]?.status).toBe('inactive');
      expect(rows.rows[0]?.generation_id).toBe(generation);
      const mapping = await db.execute('SELECT db_name FROM company_databases');
      expect(mapping.rows[0]?.db_name).toBe('old-company-db');
      const hosts = await db.execute('SELECT id FROM hosts');
      expect(hosts.rows).toHaveLength(1);
    });
  });

  test('Host company ID change cascades and revokes sessions', async () => {
    await withCompany(async (db, session) => {
      const response = await updateHostCompanySettings(db, {
        session,
        input: {
          companyId: 'company-2',
          companyName: 'Renamed Company',
        },
      });
      expect(response.session.companyId).toBe('company-2');
      const rows = await db.execute('SELECT id, generation_id FROM companies');
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0]?.id).toBe('company-2');
      expect(rows.rows[0]?.generation_id).toBe(generation);
      const hosts = await db.execute('SELECT company_id FROM hosts');
      const users = await db.execute('SELECT company_id FROM users');
      const owners = await db.execute('SELECT company_id FROM login_names');
      const mapped = await db.execute(
        'SELECT company_id FROM company_databases',
      );
      expect(hosts.rows.map((row) => row.company_id)).toEqual(['company-2']);
      expect(users.rows.map((row) => row.company_id)).toEqual(['company-2']);
      expect(owners.rows.map((row) => row.company_id)).toEqual([
        'company-2',
        'company-2',
      ]);
      expect(mapped.rows.map((row) => row.company_id)).toEqual(['company-2']);
      const sessions = await db.execute('SELECT id FROM sessions');
      expect(sessions.rows).toHaveLength(0);
    });
  });
});
