import { ApiError } from '../http';
import type { AuthSessionSnapshot } from './auth';

const HOST_SENSITIVE_VERIFICATION_TTL_MS = 30 * 1000;

type SensitiveVerificationExecutor = {
  execute(statement: {
    sql: string;
    args: Array<string | number | null>;
  }): Promise<{ rowsAffected: number }>;
};

export const consumeHostSensitiveVerification = async (
  db: SensitiveVerificationExecutor,
  session: AuthSessionSnapshot,
  now = Date.now(),
): Promise<void> => {
  const reauthenticatedAt = session.reauthenticated_at;
  if (
    reauthenticatedAt === null ||
    now - reauthenticatedAt >= HOST_SENSITIVE_VERIFICATION_TTL_MS
  ) {
    throw new ApiError(
      403,
      'この操作にはhost PINの再確認が必要です',
      'host_reauth_required',
    );
  }
  const changed = await db.execute({
    sql: `UPDATE sessions
          SET reauthenticated_at = NULL
          WHERE id = ? AND revoked_at IS NULL AND reauthenticated_at = ?`,
    args: [session.id, reauthenticatedAt],
  });
  if (changed.rowsAffected !== 1) {
    throw new ApiError(
      403,
      'この操作にはhost PINの再確認が必要です',
      'host_reauth_required',
    );
  }
};
