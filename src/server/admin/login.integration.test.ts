/** @jest-environment node */

jest.mock('../security/totp', () => ({
  generateAuthenticatorSecret: jest.fn(),
  findAuthenticatorTotpTimeStep: jest.fn(),
}));
jest.mock('../security/password', () => ({
  ...jest.requireActual('../security/password'),
  verifyPassword: jest.fn(),
  hashPassword: jest.fn(),
  isLegacyPasswordHash: jest.fn(),
}));

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient } from '../db/types';
import {
  hashPassword,
  isLegacyPasswordHash,
  verifyPassword,
} from '../security/password';
import { sealAdminMfaSecret } from '../security/seal';
import { findAuthenticatorTotpTimeStep } from '../security/totp';
import { performAdminLogin } from './login';
import { hasUsableRecoveryCode, replaceRecoveryCodes } from './mfa';
import { changeAdminPassword } from './passwordChange';

const originals = {
  secret: process.env.APP_SECRET,
  version: process.env.APP_SECRET_VERSION,
  previous: process.env.APP_SECRET_PREVIOUS_JSON,
};

const withAdminDb = async (action: (db: DbClient) => Promise<void>) => {
  process.env.APP_SECRET = 'tna-login-test-secret-aaaaaaaaaaaaaaaaaaaaaaaa';
  process.env.APP_SECRET_VERSION = 'v2';
  process.env.APP_SECRET_PREVIOUS_JSON = '';
  jest.mocked(verifyPassword).mockReset();
  jest.mocked(verifyPassword).mockImplementation(async (plain, stored) => {
    return plain === 'correct-password' && stored === 'stored-hash';
  });
  jest.mocked(isLegacyPasswordHash).mockReset();
  jest.mocked(isLegacyPasswordHash).mockReturnValue(false);
  jest.mocked(hashPassword).mockReset();
  jest.mocked(hashPassword).mockResolvedValue('next-hash');
  jest.mocked(findAuthenticatorTotpTimeStep).mockReset();
  jest.mocked(findAuthenticatorTotpTimeStep).mockReturnValue(42);

  const file = path.join(tmpdir(), 'tna-login-' + randomUUID() + '.db');
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('admin.sql'));
    const now = Date.now();
    await sqlite.execute({
      sql: "INSERT INTO admin_settings(key, value) VALUES('admin_password_hash', 'stored-hash')",
      args: [],
    });
    await sqlite.execute({
      sql: "INSERT INTO admin_mfa(key, secret_sealed, enabled, created_at, updated_at) VALUES('admin', ?, 1, ?, ?)",
      args: [sealAdminMfaSecret('test-secret'), now - 1_000, now - 1_000],
    });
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
    if (originals.secret === undefined) {
      delete process.env.APP_SECRET;
    } else {
      process.env.APP_SECRET = originals.secret;
    }
    if (originals.version === undefined) {
      delete process.env.APP_SECRET_VERSION;
    } else {
      process.env.APP_SECRET_VERSION = originals.version;
    }
    if (originals.previous === undefined) {
      delete process.env.APP_SECRET_PREVIOUS_JSON;
    } else {
      process.env.APP_SECRET_PREVIOUS_JSON = originals.previous;
    }
  }
};

const loginWithTotp = (db: DbClient) =>
  performAdminLogin(db, {
    password: 'correct-password',
    mfaCode: '123456',
    recoveryCode: '',
  });

const createSession = (db: DbClient, id: string) =>
  db.execute({
    sql: 'INSERT INTO admin_sessions(id, token_hash, csrf_token_hash, expires_at) VALUES(?, ?, ?, ?)',
    args: [id, 'token-' + id, 'csrf-' + id, Date.now() + 60_000],
  });

describe('Admin authentication and credential transactions', () => {
  test('rejects TOTP replay without a second session', async () => {
    await withAdminDb(async (db) => {
      await expect(loginWithTotp(db)).resolves.toMatchObject({
        kind: 'authenticated',
      });
      await expect(loginWithTotp(db)).rejects.toMatchObject({
        code: 'admin_totp_reused_or_state_changed',
      });
      const sessions = await db.execute('SELECT id FROM admin_sessions');
      expect(sessions.rows).toHaveLength(1);
    });
  });

  test('rollback preserves recovery code on audit failure', async () => {
    await withAdminDb(async (db) => {
      const codes = await replaceRecoveryCodes(db);
      await db.execute(
        "CREATE TRIGGER reject_audit BEFORE INSERT ON security_events BEGIN SELECT RAISE(ABORT, 'audit_unavailable'); END",
      );
      const loginWithCode = () =>
        performAdminLogin(db, {
          password: 'correct-password',
          mfaCode: '',
          recoveryCode: codes[0],
        });
      await expect(loginWithCode()).rejects.toThrow(/audit_unavailable/u);
      expect(await hasUsableRecoveryCode(db, codes[0])).toBe(true);
      const before = await db.execute('SELECT id FROM admin_sessions');
      expect(before.rows).toHaveLength(0);
      await db.execute('DROP TRIGGER reject_audit');
      await expect(loginWithCode()).resolves.toMatchObject({
        kind: 'authenticated',
      });
      expect(await hasUsableRecoveryCode(db, codes[0])).toBe(false);
      await expect(loginWithCode()).rejects.toMatchObject({
        code: 'admin_login_failed',
      });
    });
  });

  test('password change consumes MFA and revokes other sessions', async () => {
    await withAdminDb(async (db) => {
      await createSession(db, 'current');
      await createSession(db, 'other');
      await changeAdminPassword(
        db,
        {
          id: 'current',
          csrf_token_hash: 'csrf-current',
          last_seen_at: Date.now(),
        },
        {
          adminPassword: 'correct-password',
          newPassword: 'different-secure-password',
          mfaCode: '123456',
        },
      );
      const value = await db.execute(
        "SELECT value FROM admin_settings WHERE key='admin_password_hash'",
      );
      expect(value.rows[0]?.value).toBe('next-hash');
      const sessions = await db.execute(
        'SELECT id, revoked_at FROM admin_sessions ORDER BY id',
      );
      expect(sessions.rows[0]?.revoked_at).toBeNull();
      expect(sessions.rows[1]?.revoked_at).toEqual(expect.any(Number));
      const audit = await db.execute(
        "SELECT id FROM admin_audit_logs WHERE action='admin.password.update'",
      );
      expect(audit.rows).toHaveLength(1);
      const mfa = await db.execute('SELECT last_totp_counter FROM admin_mfa');
      expect(mfa.rows[0]?.last_totp_counter).toBe(42);
    });
  });

  test('failed password audit rolls back credential changes', async () => {
    await withAdminDb(async (db) => {
      await createSession(db, 'current');
      await createSession(db, 'other');
      await db.execute(
        "CREATE TRIGGER reject_password_audit BEFORE INSERT ON admin_audit_logs BEGIN SELECT RAISE(ABORT, 'audit_unavailable'); END",
      );
      await expect(
        changeAdminPassword(
          db,
          {
            id: 'current',
            csrf_token_hash: 'csrf-current',
            last_seen_at: Date.now(),
          },
          {
            adminPassword: 'correct-password',
            newPassword: 'different-secure-password',
            mfaCode: '123456',
          },
        ),
      ).rejects.toThrow(/audit_unavailable/u);
      const value = await db.execute(
        "SELECT value FROM admin_settings WHERE key='admin_password_hash'",
      );
      expect(value.rows[0]?.value).toBe('stored-hash');
      const sessions = await db.execute(
        'SELECT revoked_at FROM admin_sessions',
      );
      expect(sessions.rows).toHaveLength(2);
      expect(sessions.rows.every((row) => row.revoked_at === null)).toBe(true);
      const mfa = await db.execute('SELECT last_totp_counter FROM admin_mfa');
      expect(mfa.rows[0]?.last_totp_counter).toBeNull();
    });
  });
});
