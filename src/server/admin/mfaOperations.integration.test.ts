/** @jest-environment node */

// This suite exercises persisted MFA mutations, not the otplib TOTP parser.
jest.mock('../security/totp', () => ({
  generateAuthenticatorSecret: jest.fn(),
  findAuthenticatorTotpTimeStep: jest.fn(),
}));

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { createTestDbClient } from '../db/testClient';
import { readSchemaSql, runSqlScript } from '../db/schema';
import type { DbClient } from '../db/types';
import { sealAdminMfaSecret } from '../security/seal';
import type { AdminSessionRow } from './auth';
import { hasUsableRecoveryCode, replaceRecoveryCodes } from './mfa';
import {
  reissueAdminRecoveryCodes,
  resetVerifiedAdminMfa,
} from './mfaOperations';
import type { AdminOperationVerificationSnapshot } from './stepUp';

const testSecret = 'tna-admin-mfa-integration-secret-aaaaaaaaaaaaaaaa';
const originalEnv = {
  APP_SECRET: process.env.APP_SECRET,
  APP_SECRET_VERSION: process.env.APP_SECRET_VERSION,
  APP_SECRET_PREVIOUS_JSON: process.env.APP_SECRET_PREVIOUS_JSON,
};

const withAdminDatabase = async (
  action: (
    db: DbClient,
    session: AdminSessionRow,
    verification: AdminOperationVerificationSnapshot,
  ) => Promise<void>,
): Promise<void> => {
  process.env.APP_SECRET = testSecret;
  process.env.APP_SECRET_VERSION = 'v2';
  process.env.APP_SECRET_PREVIOUS_JSON = '';

  const dbFile = path.join(tmpdir(), 'tna-admin-mfa-' + randomUUID() + '.db');
  const sqlite = createClient({ url: 'file:' + dbFile });
  try {
    await runSqlScript(sqlite, await readSchemaSql('admin.sql'));
    const now = Date.now();
    const mfaUpdatedAt = now - 1_000;
    await sqlite.execute({
      sql: "INSERT INTO admin_settings (key, value) VALUES ('admin_password_hash', ?)",
      args: ['current-password-hash'],
    });
    await sqlite.execute({
      sql: "INSERT INTO admin_mfa (key, secret_sealed, enabled, last_totp_counter, created_at, updated_at) VALUES ('admin', ?, 1, NULL, ?, ?)",
      args: [sealAdminMfaSecret('test-mfa-secret'), mfaUpdatedAt, mfaUpdatedAt],
    });
    await sqlite.execute({
      sql: "INSERT INTO admin_sessions (id, token_hash, csrf_token_hash, expires_at, created_at, last_seen_at) VALUES ('session-1', 'token-1', 'csrf-1', ?, ?, ?)",
      args: [now + 60_000, now, now],
    });
    const db = createTestDbClient({
      execute: sqlite.execute.bind(sqlite),
      transaction: sqlite.transaction.bind(sqlite),
    });
    await action(
      db,
      { id: 'session-1', csrf_token_hash: 'csrf-1', last_seen_at: now },
      {
        passwordHash: 'current-password-hash',
        mfaUpdatedAt,
        totpCounter: 42,
      },
    );
  } finally {
    sqlite.close();
    await Promise.all(
      [dbFile, dbFile + '-wal', dbFile + '-shm'].map((file) =>
        rm(file, { force: true }),
      ),
    );
    const envKeys: (keyof typeof originalEnv)[] = [
      'APP_SECRET',
      'APP_SECRET_VERSION',
      'APP_SECRET_PREVIOUS_JSON',
    ];
    for (const key of envKeys) {
      const original = originalEnv[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
  }
};

describe('Admin MFA SQLite transactions', () => {
  test('reissues codes only once per verification', async () => {
    await withAdminDatabase(async (db, session, verification) => {
      const previous = await replaceRecoveryCodes(db);
      expect(await hasUsableRecoveryCode(db, previous[0])).toBe(true);

      const issued = await reissueAdminRecoveryCodes(db, session, verification);
      expect(issued).toHaveLength(10);
      expect(await hasUsableRecoveryCode(db, previous[0])).toBe(false);
      expect(await hasUsableRecoveryCode(db, issued[0])).toBe(true);

      await expect(
        reissueAdminRecoveryCodes(db, session, verification),
      ).rejects.toMatchObject({ code: 'admin_totp_reused_or_state_changed' });
      const recoveryCount = await db.execute(
        'SELECT COUNT(*) AS total FROM admin_recovery_codes',
      );
      expect(recoveryCount.rows[0]?.total).toBe(10);
      const events = await db.execute(
        "SELECT COUNT(*) AS total FROM security_events WHERE action='admin.mfa.recovery_codes.reissue'",
      );
      expect(events.rows[0]?.total).toBe(1);
    });
  });

  test('rolls back codes and TOTP when event persistence fails', async () => {
    await withAdminDatabase(async (db, session, verification) => {
      const previous = await replaceRecoveryCodes(db);
      await db.execute(
        "CREATE TRIGGER reject_mfa_event BEFORE INSERT ON security_events BEGIN SELECT RAISE(ABORT, 'audit_unavailable'); END",
      );

      await expect(
        reissueAdminRecoveryCodes(db, session, verification),
      ).rejects.toThrow(/audit_unavailable/u);

      const state = await db.execute('SELECT last_totp_counter FROM admin_mfa');
      expect(state.rows[0]?.last_totp_counter).toBeNull();
      expect(await hasUsableRecoveryCode(db, previous[0])).toBe(true);
      expect(
        (await db.execute('SELECT COUNT(*) AS total FROM admin_recovery_codes'))
          .rows[0]?.total,
      ).toBe(10);
    });
  });

  test('reset clears MFA and revokes every admin session', async () => {
    await withAdminDatabase(async (db, session, verification) => {
      await replaceRecoveryCodes(db);
      await db.execute({
        sql: "INSERT INTO admin_sessions (id, token_hash, csrf_token_hash, expires_at) VALUES ('session-2', 'token-2', 'csrf-2', ?)",
        args: [Date.now() + 60_000],
      });

      await resetVerifiedAdminMfa(db, session, verification);

      const mfaState = await db.execute('SELECT * FROM admin_mfa');
      const codes = await db.execute('SELECT * FROM admin_recovery_codes');
      expect(mfaState.rows).toHaveLength(0);
      expect(codes.rows).toHaveLength(0);
      const sessions = await db.execute(
        'SELECT COUNT(*) AS total FROM admin_sessions WHERE revoked_at IS NOT NULL',
      );
      expect(sessions.rows[0]?.total).toBe(2);
      const events = await db.execute(
        "SELECT COUNT(*) AS total FROM security_events WHERE action='admin.mfa.reset'",
      );
      expect(events.rows[0]?.total).toBe(1);
    });
  });
});
