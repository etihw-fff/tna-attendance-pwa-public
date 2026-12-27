import { ApiError } from '../http';
import type { DbClient, DbExecutor } from '../db/types';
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
import { writeAdminSecurityEventBestEffort } from '../security/securityEvents';
import { parseAdminOperationVerificationBody } from '../validation/adminAuth';
import { consumeAdminTotpCounter, findTotpCounter, readAdminMfa } from './mfa';
import {
  readAdminPasswordHash,
  readAdminPasswordHashAfterSchemaReady,
} from './password';

const invalid = () =>
  new ApiError(
    401,
    'AdminパスワードまたはAuthenticatorコードが違います',
    'admin_operation_verification_failed',
  );

type AdminOperationVerificationInput = {
  adminPassword?: unknown;
  mfaCode?: unknown;
};

export type AdminOperationVerificationSnapshot = {
  passwordHash: string;
  mfaUpdatedAt: number;
  totpCounter: number;
};

export async function requireAdminOperationVerification(
  db: DbClient,
  session: { id: string },
  input: AdminOperationVerificationInput,
  { action = 'admin.sensitive_action' }: { action?: string } = {},
): Promise<AdminOperationVerificationSnapshot> {
  const { adminPassword, mfaCode } = parseAdminOperationVerificationBody({
    adminPassword: input.adminPassword,
    mfaCode: input.mfaCode,
  });

  await assertAdminLoginRateLimit(db);
  const [storedPasswordHash, mfa] = await Promise.all([
    readAdminPasswordHash(db),
    readAdminMfa(db),
  ]);
  const passwordOk = await verifyPassword(adminPassword, storedPasswordHash);
  const enabledMfa = mfa?.enabled ? mfa : null;
  const totpCounter = enabledMfa
    ? findTotpCounter(enabledMfa.secret, mfaCode)
    : null;

  if (!passwordOk || !enabledMfa || totpCounter === null) {
    await recordAdminLoginFailure(db);
    await writeAdminSecurityEventBestEffort(db, {
      sessionId: session.id,
      action: 'admin.operation_verification',
      outcome: 'failure',
      details: { targetAction: action },
    });
    throw invalid();
  }

  let passwordHash = storedPasswordHash;
  if (isLegacyPasswordHash(storedPasswordHash)) {
    const upgradedPasswordHash = await hashPassword(adminPassword);
    const upgraded = await db.execute({
      sql: "UPDATE admin_settings SET value=? WHERE key='admin_password_hash' AND value=?",
      args: [upgradedPasswordHash, storedPasswordHash],
    });
    if (upgraded.rowsAffected !== 1) {
      throw new ApiError(
        409,
        'Admin認証情報が変更されました。もう一度やり直してください',
        'admin_operation_verification_state_changed',
      );
    }
    passwordHash = upgradedPasswordHash;
  }

  await clearAdminLoginFailures(db).catch((error) => {
    console.error(
      JSON.stringify({
        event: 'admin_step_up_rate_limit_clear_failed',
        action,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  });
  return {
    passwordHash,
    mfaUpdatedAt: enabledMfa.updatedAt,
    totpCounter,
  };
}

export async function assertAdminOperationVerificationCurrent(
  db: DbExecutor,
  snapshot: AdminOperationVerificationSnapshot,
): Promise<void> {
  const passwordHash = await readAdminPasswordHashAfterSchemaReady(db);
  if (passwordHash !== snapshot.passwordHash) {
    throw new ApiError(
      409,
      'Admin認証情報が変更されました。もう一度やり直してください',
      'admin_operation_verification_state_changed',
    );
  }
  await consumeAdminTotpCounter(db, {
    counter: snapshot.totpCounter,
    expectedUpdatedAt: snapshot.mfaUpdatedAt,
  });
}
