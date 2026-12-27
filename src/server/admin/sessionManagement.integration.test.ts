/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient } from '../db/types';
import {
  listAdminSessions,
  revokeAdminSessionForAdmin,
  revokeOtherAdminSessionsForAdmin,
} from './sessionManagement';

const withAdminDb = async (action: (db: DbClient) => Promise<void>) => {
  const file = path.join(tmpdir(), 'tna-session-ops-' + randomUUID() + '.db');
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('admin.sql'));
    for (const id of ['current', 'other']) {
      await sqlite.execute({
        sql: 'INSERT INTO admin_sessions(id, token_hash, csrf_token_hash, expires_at, last_seen_at) VALUES(?, ?, ?, ?, ?)',
        args: [
          id,
          'token-' + id,
          'csrf-' + id,
          Date.now() + 60_000,
          Date.now(),
        ],
      });
    }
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
  }
};

const currentSession = {
  id: 'current',
  csrf_token_hash: 'csrf-current',
  last_seen_at: 0,
};

describe('Admin session security operations in real SQLite', () => {
  test('lists and revokes other active sessions', async () => {
    await withAdminDb(async (db) => {
      const listed = await listAdminSessions(db, 'current');
      expect(listed).toHaveLength(2);
      expect(listed.find((row) => row.current)?.id).toBe('current');

      await revokeOtherAdminSessionsForAdmin(db, currentSession);
      const sessions = await db.execute(
        'SELECT id, revoked_at FROM admin_sessions ORDER BY id',
      );
      expect(sessions.rows[0]?.revoked_at).toBeNull();
      expect(sessions.rows[1]?.revoked_at).toEqual(expect.any(Number));
      expect(await listAdminSessions(db, 'current')).toHaveLength(1);
      const events = await db.execute(
        "SELECT action FROM security_events WHERE action='admin.sessions.revoke_others'",
      );
      expect(events.rows).toHaveLength(1);
    });
  });

  test('rejects self-revocation but revokes another session', async () => {
    await withAdminDb(async (db) => {
      await expect(
        revokeAdminSessionForAdmin(db, currentSession, 'current'),
      ).rejects.toMatchObject({ code: 'cannot_revoke_current_session' });
      await revokeAdminSessionForAdmin(db, currentSession, 'other');
      const sessions = await db.execute(
        'SELECT id, revoked_at FROM admin_sessions ORDER BY id',
      );
      expect(sessions.rows[0]?.revoked_at).toBeNull();
      expect(sessions.rows[1]?.revoked_at).toEqual(expect.any(Number));
    });
  });
});
