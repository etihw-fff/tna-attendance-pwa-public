import { ApiError } from '../http';
import type { DbClient } from '../db/types';
import {
  assertAdminSessionCurrent,
  revokeOtherAdminSessions,
  type AdminSessionRow,
} from './auth';
import { writeAdminAuditLog } from './audit';
import {
  assertAdminOperationVerificationCurrent,
  requireAdminOperationVerification,
} from './stepUp';
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  hashPassword,
  verifyPassword,
} from '../security/password';
import { writeAdminSecurityEvent } from '../security/securityEvents';
import { runBestEffort } from '../bestEffort';

type PasswordChangeInput = {
  adminPassword: string;
  newPassword: string;
  mfaCode: string;
};

export const changeAdminPassword = async (
  db: DbClient,
  session: AdminSessionRow,
  body: PasswordChangeInput,
): Promise<void> => {
  const { newPassword } = body;
  if (newPassword.length < ADMIN_PASSWORD_MIN_LENGTH) {
    throw new ApiError(
      400,
      `新しいパスワードは${ADMIN_PASSWORD_MIN_LENGTH}文字以上で入力してください`,
      'new_password_too_short',
    );
  }
  if (newPassword.length > ADMIN_PASSWORD_MAX_LENGTH) {
    throw new ApiError(
      400,
      `新しいパスワードは${ADMIN_PASSWORD_MAX_LENGTH}文字以内で入力してください`,
      'new_password_too_long',
    );
  }
  const verification = await requireAdminOperationVerification(
    db,
    session,
    body,
    { action: 'admin.password.update' },
  );
  if (await verifyPassword(newPassword, verification.passwordHash)) {
    throw new ApiError(
      400,
      '現在と異なる新しいパスワードを入力してください',
      'new_password_same_as_current',
    );
  }
  const nextHash = await hashPassword(newPassword);
  const now = Date.now();
  const tx = await db.transaction('write');
  let committed = false;
  try {
    await assertAdminSessionCurrent(tx, session);
    await assertAdminOperationVerificationCurrent(tx, verification);
    const changed = await tx.execute({
      sql: "UPDATE admin_settings SET value=?,updated_at=? WHERE key='admin_password_hash' AND value=?",
      args: [nextHash, now, verification.passwordHash],
    });
    if (changed.rowsAffected !== 1) {
      throw new ApiError(
        409,
        '別の操作で管理者パスワードが変更されました。再ログインしてやり直してください',
        'admin_password_update_conflict',
      );
    }
    await revokeOtherAdminSessions(tx, {
      currentSessionId: session.id,
      now,
    });
    await writeAdminAuditLog(tx, {
      sessionId: session.id,
      action: 'admin.password.update',
      targetType: 'admin',
      targetId: 'password',
      before: null,
      after: { changed: true },
    });
    await writeAdminSecurityEvent(tx, {
      sessionId: session.id,
      action: 'admin.password.update',
      outcome: 'success',
    });
    await tx.commit();
    committed = true;
  } finally {
    if (!committed) {
      await runBestEffort(
        'admin_password_update_transaction_rollback_failed',
        () => tx.rollback(),
      );
    }
    tx.close();
  }
};
