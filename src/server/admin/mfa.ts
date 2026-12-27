import { createHmac, randomBytes } from 'node:crypto';
import { isValidAdminTotpCode } from '../../utils/adminTotpContract';
import { ApiError } from '../http';
import {
  readRequiredDbBoolean,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import type { DbExecutor } from '../db/types';
import { createId } from '../id';
import { revokeAllAdminSessions } from './auth';
import {
  CURRENT_KEY_VERSION,
  derivePurposeText,
  readAvailableKeyVersions,
} from '../security/keyring';
import { openAdminMfaSecret, sealAdminMfaSecret } from '../security/seal';
import {
  findAuthenticatorTotpTimeStep,
  generateAuthenticatorSecret,
} from '../security/totp';

type AdminMfaRow = Record<string, unknown>;
export type AdminMfaState = {
  enabled: boolean;
  secret: string;
  updatedAt: number;
};
const normalizeCode = (value: string): string =>
  value.replace(/[\s-]/gu, '').toUpperCase();

const generateTotpSecret = (): string => generateAuthenticatorSecret();

export const findTotpCounter = (
  secret: string,
  code: string,
  { now = Date.now() }: { now?: number } = {},
): number | null => {
  if (!isValidAdminTotpCode(code)) return null;
  return findAuthenticatorTotpTimeStep(secret, code, now);
};

const recoveryHash = (
  code: string,
  version: string = CURRENT_KEY_VERSION(),
): string =>
  createHmac('sha256', derivePurposeText('admin-recovery-code', version))
    .update(normalizeCode(code))
    .digest('hex');

const recoveryHashes = (code: string): string[] =>
  readAvailableKeyVersions().map((version) => recoveryHash(code, version));

const makeRecoveryCode = (): string =>
  `${randomBytes(4).toString('hex').toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`;
const generateRecoveryCodes = (): string[] =>
  Array.from({ length: 10 }, makeRecoveryCode);

const parseAdminMfaState = (row: AdminMfaRow): AdminMfaState => {
  const secretSealed = readRequiredDbNonEmptyString(
    row.secret_sealed,
    'admin_mfa.secret_sealed',
  );
  return {
    enabled: readRequiredDbBoolean(row.enabled, 'admin_mfa.enabled'),
    secret: openAdminMfaSecret(secretSealed),
    updatedAt: readRequiredDbInteger(row.updated_at, 'admin_mfa.updated_at'),
  };
};

const readAdminMfaRow = async (db: DbExecutor): Promise<AdminMfaRow | null> => {
  const result = await db.execute({
    sql: `SELECT secret_sealed, enabled, updated_at
          FROM admin_mfa WHERE key='admin' LIMIT 1`,
    args: [],
  });
  return result.rows[0] ?? null;
};

export const readAdminMfa = async (
  db: DbExecutor,
): Promise<AdminMfaState | null> => {
  const row = await readAdminMfaRow(db);
  if (!row) return null;
  return parseAdminMfaState(row);
};

export const ensurePendingAdminMfa = async (
  db: DbExecutor,
): Promise<AdminMfaState> => {
  const existing = await readAdminMfa(db);
  if (existing) return existing;
  const secret = generateTotpSecret();
  const now = Date.now();
  await db.execute({
    sql: `INSERT OR IGNORE INTO admin_mfa
          (key, secret_sealed, enabled, last_totp_counter, created_at, updated_at)
          VALUES('admin', ?, 0, NULL, ?, ?)`,
    args: [sealAdminMfaSecret(secret), now, now],
  });
  const pending = await readAdminMfa(db);
  if (!pending) {
    throw new Error(
      'Database row invariant violation: admin_mfa row must exist after initialization',
    );
  }
  return pending;
};

export const consumeAdminTotpCounter = async (
  tx: DbExecutor,
  {
    counter,
    expectedUpdatedAt,
    requireEnabled = true,
  }: {
    counter: number;
    expectedUpdatedAt: number;
    requireEnabled?: boolean;
  },
): Promise<void> => {
  if (!Number.isInteger(counter)) {
    throw new ApiError(
      401,
      'Authenticatorコードが違います',
      'admin_totp_invalid',
    );
  }
  const enabledClause = requireEnabled ? 'AND enabled = 1' : '';
  const now = Date.now();
  const result = await tx.execute({
    sql: `UPDATE admin_mfa
          SET last_totp_counter = ?, updated_at = ?
          WHERE key = 'admin'
            ${enabledClause}
            AND updated_at = ?
            AND (last_totp_counter IS NULL OR last_totp_counter < ?)`,
    args: [counter, now, expectedUpdatedAt, counter],
  });
  if (result.rowsAffected !== 1) {
    throw new ApiError(
      409,
      'Authenticatorコードが既に使用されたか、MFA状態が変更されています。もう一度やり直してください',
      'admin_totp_reused_or_state_changed',
    );
  }
};

export const enableAdminMfa = async (
  tx: DbExecutor,
  secret: string,
  {
    expectedUpdatedAt,
    totpCounter,
  }: { expectedUpdatedAt: number; totpCounter: number },
): Promise<string[]> => {
  const now = Date.now();
  const codes = generateRecoveryCodes();
  const currentRow = await readAdminMfaRow(tx);
  const current = currentRow ? parseAdminMfaState(currentRow) : null;
  if (!current || current.enabled || current.secret !== secret) {
    throw new ApiError(
      409,
      'MFA設定状態が変更されました。最初からやり直してください',
      'admin_mfa_setup_changed',
    );
  }
  if (!Number.isInteger(totpCounter)) {
    throw new ApiError(
      401,
      'Authenticatorコードが違います',
      'admin_totp_invalid',
    );
  }
  const result = await tx.execute({
    sql: `UPDATE admin_mfa
          SET enabled = 1,
              last_totp_counter = ?,
              updated_at = ?
          WHERE key = 'admin'
            AND enabled = 0
            AND updated_at = ?
            AND (last_totp_counter IS NULL OR last_totp_counter < ?)`,
    args: [totpCounter, now, expectedUpdatedAt, totpCounter],
  });
  if (result.rowsAffected !== 1) {
    throw new ApiError(
      409,
      'MFA設定状態が変更されました。最初からやり直してください',
      'admin_mfa_setup_changed',
    );
  }
  await tx.execute({ sql: 'DELETE FROM admin_recovery_codes', args: [] });
  for (const code of codes) {
    await tx.execute({
      sql: 'INSERT INTO admin_recovery_codes(id, code_hash, used_at, created_at) VALUES(?, ?, NULL, ?)',
      args: [createId('recovery'), recoveryHash(code), now],
    });
  }
  return codes;
};

export const hasUsableRecoveryCode = async (
  db: DbExecutor,
  code: string,
): Promise<boolean> => {
  const hashes = recoveryHashes(code);
  const placeholders = hashes.map(() => '?').join(', ');
  const row = (
    await db.execute({
      sql: `SELECT id FROM admin_recovery_codes WHERE code_hash IN (${placeholders}) AND used_at IS NULL LIMIT 1`,
      args: hashes,
    })
  ).rows[0];
  return Boolean(row);
};

export const consumeRecoveryCode = async (
  tx: DbExecutor,
  code: string,
): Promise<boolean> => {
  const hashes = recoveryHashes(code);
  const placeholders = hashes.map(() => '?').join(', ');
  const result = await tx.execute({
    sql: `UPDATE admin_recovery_codes SET used_at=? WHERE code_hash IN (${placeholders}) AND used_at IS NULL`,
    args: [Date.now(), ...hashes],
  });
  return result.rowsAffected === 1;
};

export const replaceRecoveryCodes = async (
  tx: DbExecutor,
): Promise<string[]> => {
  const codes = generateRecoveryCodes();
  const now = Date.now();
  await tx.execute({ sql: 'DELETE FROM admin_recovery_codes', args: [] });
  for (const code of codes) {
    await tx.execute({
      sql: 'INSERT INTO admin_recovery_codes(id, code_hash, used_at, created_at) VALUES(?, ?, NULL, ?)',
      args: [createId('recovery'), recoveryHash(code), now],
    });
  }
  return codes;
};

export const resetAdminMfa = async (tx: DbExecutor): Promise<void> => {
  await tx.execute({ sql: 'DELETE FROM admin_recovery_codes', args: [] });
  await tx.execute({ sql: 'DELETE FROM admin_mfa', args: [] });
  await revokeAllAdminSessions(tx);
};
