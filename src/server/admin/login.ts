import { ApiError } from '../http';
import type { DbClient } from '../db/types';
import { assertAdminSchemaReady } from '../db/adminSchema';
import { createAdminSessionRecord } from './auth';
import {
  readAdminPasswordHash,
  readAdminPasswordHashAfterSchemaReady,
} from './password';
import {
  consumeAdminTotpCounter,
  consumeRecoveryCode,
  enableAdminMfa,
  ensurePendingAdminMfa,
  findTotpCounter,
  hasUsableRecoveryCode,
  readAdminMfa,
} from './mfa';
import {
  assertAdminLoginRateLimit,
  clearAdminLoginFailures,
  recordAdminLoginFailure,
} from '../security/loginRateLimit';
import {
  hashPassword,
  isLegacyPasswordHash,
  verifyPassword,
} from '../security/password';
import {
  writeAdminSecurityEvent,
  writeAdminSecurityEventBestEffort,
} from '../security/securityEvents';
import { runBestEffort } from '../bestEffort';
import { toUnknownRecord } from '../../utils/unknownRecord';

type AdminLoginInput = {
  password: string;
  mfaCode: string;
  recoveryCode: string;
};
type AdminLoginVerification =
  | { kind: 'enabled_totp'; counter: number }
  | { kind: 'enabled_recovery'; recoveryCode: string }
  | { kind: 'setup_totp'; counter: number };
export type AdminLoginResult =
  | { kind: 'mfa_setup_required'; setupSecret: string }
  | { kind: 'mfa_required' }
  | {
      kind: 'authenticated';
      session: ReturnType<typeof createAdminSessionRecord>;
      recoveryCodes: string[] | null;
    };

const invalid = () =>
  new ApiError(
    401,
    '管理者パスワードまたは認証コードが違います',
    'admin_login_failed',
  );
const errorCodeOf = (error: unknown): string =>
  String(toUnknownRecord(error).code || '');

const createInvalidAdminLoginError = async (
  db: DbClient,
  reason: 'password' | 'totp' | 'recovery_code' | 'mfa_setup_totp',
): Promise<ApiError> => {
  await recordAdminLoginFailure(db);
  await writeAdminSecurityEventBestEffort(db, {
    action: 'admin.login',
    outcome: 'failure',
    details: { reason },
  });
  return invalid();
};

export const performAdminLogin = async (
  db: DbClient,
  { password, mfaCode, recoveryCode }: AdminLoginInput,
): Promise<AdminLoginResult> => {
  try {
    await assertAdminSchemaReady(db);
    await assertAdminLoginRateLimit(db);
    let expectedPasswordHash = await readAdminPasswordHash(db);
    if (!(await verifyPassword(password, expectedPasswordHash))) {
      throw await createInvalidAdminLoginError(db, 'password');
    }
    if (isLegacyPasswordHash(expectedPasswordHash)) {
      const upgradedPasswordHash = await hashPassword(password);
      const upgraded = await db.execute({
        sql: "UPDATE admin_settings SET value=? WHERE key='admin_password_hash' AND value=?",
        args: [upgradedPasswordHash, expectedPasswordHash],
      });
      if (upgraded.rowsAffected === 1) {
        expectedPasswordHash = upgradedPasswordHash;
      }
    }

    let mfa = await readAdminMfa(db);
    if (!mfa) mfa = await ensurePendingAdminMfa(db);
    if (!mfa.enabled && !mfaCode) {
      return { kind: 'mfa_setup_required', setupSecret: mfa.secret };
    }

    let verification: AdminLoginVerification;
    if (mfa.enabled) {
      if (mfaCode) {
        const candidateCounter = findTotpCounter(mfa.secret, mfaCode);
        if (candidateCounter === null) {
          throw await createInvalidAdminLoginError(db, 'totp');
        }
        verification = { kind: 'enabled_totp', counter: candidateCounter };
      } else if (recoveryCode) {
        if (!(await hasUsableRecoveryCode(db, recoveryCode))) {
          throw await createInvalidAdminLoginError(db, 'recovery_code');
        }
        verification = { kind: 'enabled_recovery', recoveryCode };
      } else {
        return { kind: 'mfa_required' };
      }
    } else {
      const candidateCounter = findTotpCounter(mfa.secret, mfaCode);
      if (candidateCounter === null) {
        throw await createInvalidAdminLoginError(db, 'mfa_setup_totp');
      }
      verification = { kind: 'setup_totp', counter: candidateCounter };
    }

    const { session, recoveryCodes } = await (async () => {
      const tx = await db.transaction('write');
      let committed = false;
      try {
        const currentHash = await readAdminPasswordHashAfterSchemaReady(tx);
        if (currentHash !== expectedPasswordHash) {
          throw new ApiError(
            409,
            '管理者パスワードが変更されました。最初からログインしてください',
            'admin_password_changed_during_login',
          );
        }

        let issuedRecoveryCodes: string[] | null = null;
        if (verification.kind === 'enabled_recovery') {
          if (!(await consumeRecoveryCode(tx, verification.recoveryCode))) {
            throw new ApiError(
              409,
              'Recovery Codeが別のログインで使用されました。最初からログインしてください',
              'admin_recovery_code_used_during_login',
            );
          }
        } else if (verification.kind === 'enabled_totp') {
          await consumeAdminTotpCounter(tx, {
            counter: verification.counter,
            expectedUpdatedAt: mfa.updatedAt,
          });
        } else {
          issuedRecoveryCodes = await enableAdminMfa(tx, mfa.secret, {
            expectedUpdatedAt: mfa.updatedAt,
            totpCounter: verification.counter,
          });
        }

        const createdSession = createAdminSessionRecord();
        await tx.execute({
          sql: `INSERT INTO admin_sessions(id, token_hash, csrf_token_hash, expires_at, revoked_at, created_at, last_seen_at)
                VALUES(?, ?, ?, ?, NULL, ?, ?)`,
          args: [
            createdSession.id,
            createdSession.tokenHash,
            createdSession.csrfTokenHash,
            createdSession.expiresAt,
            createdSession.createdAt,
            createdSession.createdAt,
          ],
        });
        if (verification.kind === 'setup_totp') {
          await writeAdminSecurityEvent(tx, {
            sessionId: createdSession.id,
            action: 'admin.mfa.setup',
            outcome: 'success',
            details: { recoveryCodeUsed: false },
          });
          await writeAdminSecurityEvent(tx, {
            sessionId: createdSession.id,
            action: 'admin.login',
            outcome: 'success',
            details: { recoveryCodeUsed: false, mfaSetupCompleted: true },
          });
        } else {
          await writeAdminSecurityEvent(tx, {
            sessionId: createdSession.id,
            action: 'admin.login',
            outcome: 'success',
            details: {
              recoveryCodeUsed: verification.kind === 'enabled_recovery',
            },
          });
        }
        await tx.commit();
        committed = true;
        return {
          session: createdSession,
          recoveryCodes: issuedRecoveryCodes,
        };
      } finally {
        if (!committed) {
          await runBestEffort('admin_login_transaction_rollback_failed', () =>
            tx.rollback(),
          );
        }
        tx.close();
      }
    })();

    await clearAdminLoginFailures(db).catch((error) => {
      console.error(
        JSON.stringify({
          event: 'admin_login_rate_limit_clear_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    });
    return { kind: 'authenticated', session, recoveryCodes };
  } catch (error: unknown) {
    const code = errorCodeOf(error);
    if (code === 'login_rate_limited' || code === 'login_failure_throttled') {
      await writeAdminSecurityEventBestEffort(db, {
        action: 'admin.login',
        outcome: 'blocked',
        details: { code },
      });
    }
    throw error;
  }
};
