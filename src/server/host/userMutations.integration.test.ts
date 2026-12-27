/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient } from '../db/types';
import type { AuthSessionSnapshot } from '../security/auth';
import {
  createHostManagedUser,
  deactivateHostManagedUser,
  updateHostManagedUser,
} from './userMutations';

jest.setTimeout(60_000);

const generation = 'company_generation_host_user_test';
const originalSecret = process.env.APP_SECRET;
const originalVersion = process.env.APP_SECRET_VERSION;
const originalPrevious = process.env.APP_SECRET_PREVIOUS_JSON;

const withHostDb = async (
  action: (db: DbClient, session: AuthSessionSnapshot) => Promise<void>,
): Promise<void> => {
  process.env.APP_SECRET = 'tna-host-test-secret-aaaaaaaaaaaaaaaaaaaaaaaa';
  process.env.APP_SECRET_VERSION = 'v2';
  process.env.APP_SECRET_PREVIOUS_JSON = '';
  const file = path.join(tmpdir(), 'tna-host-users-' + randomUUID() + '.db');
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('management.sql'));
    await sqlite.execute({
      sql: "INSERT INTO companies(id, generation_id, name) VALUES('company-1', ?, 'Company One')",
      args: [generation],
    });
    await sqlite.execute({
      sql: "INSERT INTO hosts(id, company_id, display_name, display_name_key, login_name) VALUES('host-1', 'company-1', 'Host', 'host', 'host01')",
      args: [],
    });
    await sqlite.execute({
      sql: "INSERT INTO sessions(id, company_id, actor_type, actor_id, token_hash, csrf_token_hash, expires_at) VALUES('host-session', 'company-1', 'host', 'host-1', 'token-host', 'csrf-host', ?)",
      args: [Date.now() + 60_000],
    });
    const db = createTestDbClient({
      execute: sqlite.execute.bind(sqlite),
      transaction: sqlite.transaction.bind(sqlite),
    });
    const session: AuthSessionSnapshot = {
      id: 'host-session',
      company_id: 'company-1',
      company_generation_id: generation,
      actor_type: 'host',
      actor_id: 'host-1',
      csrf_token_hash: 'csrf-host',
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
    if (originalPrevious === undefined)
      delete process.env.APP_SECRET_PREVIOUS_JSON;
    else process.env.APP_SECRET_PREVIOUS_JSON = originalPrevious;
  }
};

const createUser = (db: DbClient, session: AuthSessionSnapshot) =>
  createHostManagedUser(db, {
    session,
    companyId: 'company-1',
    input: { displayName: 'User One', loginName: 'user01', pin: '1234' },
  });

describe('Host user lifecycle with real SQLite', () => {
  test('create, edit and deactivate retain the user row', async () => {
    await withHostDb(async (db, session) => {
      const created = await createUser(db, session);
      expect(created.isActive).toBe(true);
      await db.execute({
        sql: "INSERT INTO sessions(id, company_id, actor_type, actor_id, token_hash, csrf_token_hash, expires_at) VALUES('user-session', 'company-1', 'user', ?, 'token-user', 'csrf-user', ?)",
        args: [created.id, Date.now() + 60_000],
      });
      const edited = await updateHostManagedUser(db, {
        session,
        userId: created.id,
        input: {
          expectedUpdatedAt: created.updatedAt,
          displayName: 'User Two',
          loginName: 'user02',
          pin: '4321',
        },
      });
      expect(edited.updatedAt).toBeGreaterThan(created.updatedAt);
      const revoked = await db.execute(
        "SELECT revoked_at FROM sessions WHERE id='user-session'",
      );
      expect(revoked.rows[0]?.revoked_at).toEqual(expect.any(Number));

      await expect(
        updateHostManagedUser(db, {
          session,
          userId: created.id,
          input: {
            expectedUpdatedAt: created.updatedAt,
            displayName: 'Stale',
          },
        }),
      ).rejects.toMatchObject({ code: 'user_update_conflict' });

      await deactivateHostManagedUser(db, { session, userId: created.id });
      const saved = await db.execute({
        sql: 'SELECT display_name, is_active, pin_hash FROM users WHERE id=?',
        args: [created.id],
      });
      expect(saved.rows).toHaveLength(1);
      expect(saved.rows[0]?.display_name).toBe('User Two');
      expect(saved.rows[0]?.is_active).toBe(0);
      expect(saved.rows[0]?.pin_hash).toBeNull();
      const events = await db.execute(
        "SELECT action FROM security_events WHERE action LIKE 'user.%' ORDER BY created_at, rowid",
      );
      expect(events.rows.map((row) => row.action)).toEqual([
        'user.create',
        'user.pin.update',
        'user.deactivate',
      ]);
    });
  });

  test('cannot mutate a user belonging to a different company', async () => {
    await withHostDb(async (db, session) => {
      await db.execute({
        sql: "INSERT INTO companies(id, name) VALUES('company-2', 'Other Company')",
        args: [],
      });
      await db.execute({
        sql: "INSERT INTO users(id, company_id, display_name, display_name_key, login_name) VALUES('other-user', 'company-2', 'Other User', 'other user', 'other01')",
        args: [],
      });
      const row = await db.execute(
        "SELECT updated_at FROM users WHERE id='other-user'",
      );
      await expect(
        updateHostManagedUser(db, {
          session,
          userId: 'other-user',
          input: { expectedUpdatedAt: Number(row.rows[0]?.updated_at) },
        }),
      ).rejects.toMatchObject({ code: 'user_not_found' });
      await expect(
        deactivateHostManagedUser(db, {
          session,
          userId: 'other-user',
        }),
      ).rejects.toMatchObject({ code: 'user_not_found' });
      const preserved = await db.execute(
        "SELECT is_active FROM users WHERE id='other-user'",
      );
      expect(preserved.rows[0]?.is_active).toBe(1);
    });
  });
});
