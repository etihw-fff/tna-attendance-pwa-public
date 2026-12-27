/** @jest-environment node */

jest.mock('./pin', () => ({
  verifyPin: jest.fn(),
  verifyPinWithDummyHash: jest.fn(),
  isLegacyPinHash: jest.fn(),
  hashPin: jest.fn(),
}));

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient } from '../db/types';
import { isLegacyPinHash, verifyPin, verifyPinWithDummyHash } from './pin';
import { authenticateLogin } from './loginSession';

const withLoginDb = async (action: (db: DbClient) => Promise<void>) => {
  jest.mocked(verifyPin).mockReset();
  jest.mocked(verifyPin).mockResolvedValue(true);
  jest.mocked(verifyPinWithDummyHash).mockReset();
  jest.mocked(verifyPinWithDummyHash).mockResolvedValue(false);
  jest.mocked(isLegacyPinHash).mockReset();
  jest.mocked(isLegacyPinHash).mockReturnValue(false);

  const file = path.join(
    tmpdir(),
    'tna-credential-login-' + randomUUID() + '.db',
  );
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('management.sql'));
    await sqlite.execute({
      sql: "INSERT INTO companies(id, generation_id, name) VALUES('company-1', 'company_generation_login', 'Company One')",
      args: [],
    });
    for (const actorType of ['user', 'host']) {
      const table = actorType === 'user' ? 'users' : 'hosts';
      await sqlite.execute({
        sql: [
          'INSERT INTO ' + table,
          '(id, company_id, display_name, display_name_key, login_name, pin_hash)',
          'VALUES(?, ?, ?, ?, ?, ?)',
        ].join(' '),
        args: [
          actorType + '-1',
          'company-1',
          'Example',
          actorType,
          actorType + '01',
          'stored-pin-hash',
        ],
      });
      await sqlite.execute({
        sql: 'INSERT INTO login_names(login_key, actor_type, actor_id, company_id) VALUES(?, ?, ?, ?)',
        args: [actorType + '01', actorType, actorType + '-1', 'company-1'],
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

describe('Host and User login transaction with real SQLite', () => {
  test.each(['user', 'host'])('creates a %s session', async (actorType) => {
    await withLoginDb(async (db) => {
      const result = await authenticateLogin(db, {
        loginName: actorType + '01',
        pin: '1234',
      });
      expect(result.payload.role).toBe(actorType);
      const rows = await db.execute(
        'SELECT actor_type, actor_id FROM sessions',
      );
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0]?.actor_type).toBe(actorType);
      expect(rows.rows[0]?.actor_id).toBe(actorType + '-1');
      const events = await db.execute(
        "SELECT outcome FROM security_events WHERE action='auth.login'",
      );
      expect(events.rows[0]?.outcome).toBe('success');
    });
  });

  test('wrong PIN cannot create a session', async () => {
    await withLoginDb(async (db) => {
      jest.mocked(verifyPin).mockResolvedValue(false);
      await expect(
        authenticateLogin(db, { loginName: 'user01', pin: '0000' }),
      ).rejects.toMatchObject({ code: 'invalid_credentials' });
      const sessions = await db.execute('SELECT id FROM sessions');
      expect(sessions.rows).toHaveLength(0);
    });
  });

  test('repeated Host PIN failures trigger a temporary cooldown', async () => {
    await withLoginDb(async (db) => {
      jest.mocked(verifyPin).mockResolvedValue(false);
      for (let attempt = 0; attempt < 7; attempt += 1) {
        await expect(
          authenticateLogin(db, { loginName: 'host01', pin: '0000' }),
        ).rejects.toMatchObject({ code: 'invalid_credentials' });
      }
      jest.mocked(verifyPin).mockClear();
      jest.mocked(verifyPin).mockResolvedValue(true);
      await expect(
        authenticateLogin(db, { loginName: 'host01', pin: '1234' }),
      ).rejects.toMatchObject({ status: 429 });
      expect(verifyPin).not.toHaveBeenCalled();

      await db.execute('UPDATE login_rate_limits SET cooldown_until=0');
      await expect(
        authenticateLogin(db, { loginName: 'host01', pin: '1234' }),
      ).resolves.toMatchObject({ payload: { role: 'host' } });
      const buckets = await db.execute(
        'SELECT failure_count, cooldown_until FROM login_rate_limits',
      );
      expect(buckets.rows).toHaveLength(1);
      expect(buckets.rows[0]?.failure_count).toBe(0);
      expect(buckets.rows[0]?.cooldown_until).toBeNull();
    });
  });

  test('Host attempt limit expires without affecting User login', async () => {
    await withLoginDb(async (db) => {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await authenticateLogin(db, { loginName: 'host01', pin: '1234' });
      }
      await expect(
        authenticateLogin(db, { loginName: 'host01', pin: '1234' }),
      ).rejects.toMatchObject({ code: 'login_rate_limited' });
      jest.mocked(verifyPin).mockResolvedValue(false);
      for (let attempt = 0; attempt < 25; attempt += 1) {
        await expect(
          authenticateLogin(db, { loginName: 'user01', pin: '0000' }),
        ).rejects.toMatchObject({ code: 'invalid_credentials' });
      }
      jest.mocked(verifyPin).mockResolvedValue(true);
      await expect(
        authenticateLogin(db, { loginName: 'user01', pin: '1234' }),
      ).resolves.toMatchObject({ payload: { role: 'user' } });
      await db.execute('UPDATE login_rate_limits SET expires_at=0');
      await expect(
        authenticateLogin(db, { loginName: 'host01', pin: '1234' }),
      ).resolves.toMatchObject({ payload: { role: 'host' } });
    });
  });

  test('suspension prevents login even with correct credentials', async () => {
    await withLoginDb(async (db) => {
      await db.execute(
        "UPDATE companies SET status='inactive' WHERE id='company-1'",
      );
      await expect(
        authenticateLogin(db, { loginName: 'host01', pin: '1234' }),
      ).rejects.toMatchObject({ code: 'company_suspended' });
      const sessions = await db.execute('SELECT id FROM sessions');
      expect(sessions.rows).toHaveLength(0);
    });
  });

  test('rejects a PIN changed after verification', async () => {
    await withLoginDb(async (db) => {
      jest.mocked(verifyPin).mockImplementation(async () => {
        await db.execute(
          "UPDATE users SET pin_hash='changed-hash' WHERE id='user-1'",
        );
        return true;
      });
      await expect(
        authenticateLogin(db, { loginName: 'user01', pin: '1234' }),
      ).rejects.toMatchObject({ code: 'invalid_credentials' });
      const sessions = await db.execute('SELECT id FROM sessions');
      expect(sessions.rows).toHaveLength(0);
    });
  });
});
