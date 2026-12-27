import { ApiError } from '../http';
import type { DbExecutor } from '../db/types';
import type { SessionActorType } from './session';

export type SessionSnapshot = {
  id: string;
  company_id: string;
  actor_type: SessionActorType;
  actor_id: string;
  company_generation_id: string;
};

export const assertSessionSnapshotCurrent = async <T extends SessionSnapshot>(
  db: DbExecutor,
  session: T,
  { now = Date.now() }: { now?: number } = {},
): Promise<T> => {
  const table = session.actor_type === 'host' ? 'hosts' : 'users';
  const result = await db.execute({
    sql: `SELECT s.id
          FROM sessions s
          INNER JOIN companies c ON c.id = s.company_id
          INNER JOIN ${table} a ON a.id = s.actor_id AND a.company_id = s.company_id
          WHERE s.id = ?
            AND s.revoked_at IS NULL
            AND s.expires_at > ?
            AND c.generation_id = ?
            AND c.status = 'active'
            AND c.delete_state IS NULL
            AND a.is_active = 1
          LIMIT 1`,
    args: [session.id, now, session.company_generation_id],
  });
  if (!result.rows[0]) {
    throw new ApiError(
      401,
      '会社情報またはログイン状態が変更されました。再ログインしてください',
      'session_state_changed',
    );
  }
  return session;
};
