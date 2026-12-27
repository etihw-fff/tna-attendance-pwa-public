import { assertAdminSchemaReady } from '../db/adminSchema';
import {
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import { ApiError } from '../http';
import type { ApiRequest } from '../http';
import type { DbClient, DbExecutor } from '../db/types';
import { createId, createOpaqueToken } from '../id';
import { hashCsrfToken, hashToken } from '../security/session';
import { buildStrictCookieParts, parseCookies } from '../cookies';
import { writeAdminSecurityEventBestEffort } from '../security/securityEvents';

const ADMIN_COOKIE_NAME = 'tna_admin_session';
const ADMIN_CSRF_COOKIE_NAME = 'tna_admin_csrf';
const ABSOLUTE_MS = 12 * 60 * 60 * 1000;
export const ADMIN_SESSION_IDLE_TTL_MS = 30 * 60 * 1000;

export type AdminSessionRow = {
  id: string;
  csrf_token_hash: string;
  last_seen_at: number;
};

const parseAdminSessionRow = (
  row: Record<string, unknown> | undefined,
): AdminSessionRow | null => {
  if (!row) return null;
  return {
    id: readRequiredDbNonEmptyString(row.id, 'admin_sessions.id'),
    csrf_token_hash: readRequiredDbNonEmptyString(
      row.csrf_token_hash,
      'admin_sessions.csrf_token_hash',
    ),
    last_seen_at: readRequiredDbInteger(
      row.last_seen_at,
      'admin_sessions.last_seen_at',
    ),
  };
};

type AdminCookieOptions = { token: string; maxAgeSeconds?: number };

export const createAdminSessionRecord = () => {
  const token = createOpaqueToken();
  const csrfToken = createOpaqueToken();
  const now = Date.now();
  return {
    id: createId('admin_sess'),
    token,
    tokenHash: hashToken(token),
    csrfToken,
    csrfTokenHash: hashCsrfToken(csrfToken),
    createdAt: now,
    expiresAt: now + ABSOLUTE_MS,
  };
};

export const getAdminSessionCookieOptions = ({
  token,
  maxAgeSeconds = ABSOLUTE_MS / 1000,
}: AdminCookieOptions): string =>
  [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    ...buildStrictCookieParts({ maxAgeSeconds, httpOnly: true }),
  ].join('; ');

export const getAdminCsrfCookieOptions = ({
  token,
  maxAgeSeconds = ABSOLUTE_MS / 1000,
}: AdminCookieOptions): string =>
  [
    `${ADMIN_CSRF_COOKIE_NAME}=${encodeURIComponent(token)}`,
    ...buildStrictCookieParts({ maxAgeSeconds }),
  ].join('; ');

export const clearAdminSessionCookie = () =>
  getAdminSessionCookieOptions({ token: '', maxAgeSeconds: 0 });
export const clearAdminCsrfCookie = () =>
  getAdminCsrfCookieOptions({ token: '', maxAgeSeconds: 0 });
const readAdminSessionToken = (req: ApiRequest): string =>
  parseCookies(req)[ADMIN_COOKIE_NAME] || '';

export const revokeAdminSessionRow = async (
  db: DbExecutor,
  { sessionId, now = Date.now() }: { sessionId: string; now?: number },
): Promise<boolean> => {
  const result = await db.execute({
    sql: 'UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
    args: [now, sessionId],
  });
  return result.rowsAffected === 1;
};

export const revokeAdminSession = async (
  db: DbClient,
  {
    sessionId,
    action,
    now = Date.now(),
  }: { sessionId: string; action: string; now?: number },
): Promise<boolean> => {
  const changed = await revokeAdminSessionRow(db, { sessionId, now });
  if (changed) {
    await writeAdminSecurityEventBestEffort(db, {
      sessionId,
      action,
      outcome: 'info',
    });
  }
  return changed;
};

export const revokeOtherAdminSessions = async (
  db: DbExecutor,
  {
    currentSessionId,
    now = Date.now(),
  }: { currentSessionId: string; now?: number },
): Promise<number> => {
  const result = await db.execute({
    sql: 'UPDATE admin_sessions SET revoked_at=? WHERE id<>? AND revoked_at IS NULL',
    args: [now, currentSessionId],
  });
  return result.rowsAffected;
};

export const revokeAllAdminSessions = async (
  db: DbExecutor,
  { now = Date.now() }: { now?: number } = {},
): Promise<number> => {
  const result = await db.execute({
    sql: 'UPDATE admin_sessions SET revoked_at=? WHERE revoked_at IS NULL',
    args: [now],
  });
  return result.rowsAffected;
};

export const assertAdminSessionCurrent = async <T extends AdminSessionRow>(
  db: DbExecutor,
  session: T,
  { now = Date.now() }: { now?: number } = {},
): Promise<T> => {
  const row = (
    await db.execute({
      sql: `SELECT id
            FROM admin_sessions
            WHERE id = ?
              AND revoked_at IS NULL
              AND expires_at > ?
            LIMIT 1`,
      args: [session.id, now],
    })
  ).rows[0];
  if (!row) {
    throw new ApiError(
      401,
      '管理者ログインの有効期限が切れています',
      'admin_session_invalid',
    );
  }
  return session;
};

export const requireAdminSession = async (
  db: DbClient,
  req: ApiRequest,
  { requireCsrf = false }: { requireCsrf?: boolean } = {},
): Promise<AdminSessionRow> => {
  await assertAdminSchemaReady(db);
  const token = readAdminSessionToken(req);
  if (!token)
    throw new ApiError(401, '管理者ログインが必要です', 'admin_auth_required');
  const now = Date.now();
  const sessionResult = await db.execute({
    sql: `SELECT id, csrf_token_hash, last_seen_at
          FROM admin_sessions
          WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?
          LIMIT 1`,
    args: [hashToken(token), now],
  });
  const session = parseAdminSessionRow(sessionResult.rows[0]);
  if (!session)
    throw new ApiError(
      401,
      '管理者ログインの有効期限が切れています',
      'admin_session_invalid',
    );
  if (now - session.last_seen_at >= ADMIN_SESSION_IDLE_TTL_MS) {
    await revokeAdminSession(db, {
      sessionId: session.id,
      action: 'admin.session.idle_expired',
      now,
    });
    throw new ApiError(
      401,
      '30分以上操作がなかったため再ログインしてください',
      'admin_session_idle_expired',
    );
  }
  if (requireCsrf) {
    const csrfToken = req.headers['x-admin-csrf'] || '';
    if (!csrfToken || hashCsrfToken(csrfToken) !== session.csrf_token_hash) {
      throw new ApiError(
        403,
        '管理者操作を確認できませんでした。再ログインしてください',
        'admin_csrf_invalid',
      );
    }
  }
  if (now - session.last_seen_at > 60_000) {
    await db.execute({
      sql: 'UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?',
      args: [now, session.id],
    });
  }
  return session;
};
