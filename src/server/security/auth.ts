import { runBestEffort } from '../bestEffort';
import { ApiError } from '../http';
import type { ApiRequest } from '../http';
import { buildStrictCookieParts, parseCookies } from '../cookies';
import {
  readNullableDbInteger,
  readRequiredDbEnum,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import {
  hashCsrfToken,
  hashToken,
  SESSION_ABSOLUTE_TTL_MS,
  SESSION_IDLE_TTL_MS,
} from './session';
import type { SessionActorType } from './session';
import { writeSecurityEventBestEffort } from './securityEvents';
import type { SecurityEventEntry } from './securityEvents';
import { assertSessionSnapshotCurrent } from './sessionSnapshot';
import type { SessionSnapshot } from './sessionSnapshot';
import type { DbClient, DbExecutor } from '../db/types';
import { isSafeHttpMethod } from '../../utils/httpMethodContract';
import { SESSION_ACTOR_TYPES } from '../../utils/runtimeContracts';

const SESSION_COOKIE_NAME = 'tna_session';
const CSRF_COOKIE_NAME = 'tna_csrf';
export type AuthSessionSnapshot = SessionSnapshot & {
  csrf_token_hash: string;
  reauthenticated_at: number | null;
  last_seen_at: number;
};

const parseAuthSessionSnapshot = (
  row: Record<string, unknown> | undefined,
): AuthSessionSnapshot | null => {
  if (!row) return null;
  return {
    id: readRequiredDbNonEmptyString(row.id, 'sessions.id'),
    company_id: readRequiredDbNonEmptyString(
      row.company_id,
      'sessions.company_id',
    ),
    actor_type: readRequiredDbEnum(
      row.actor_type,
      'sessions.actor_type',
      SESSION_ACTOR_TYPES,
    ),
    actor_id: readRequiredDbNonEmptyString(row.actor_id, 'sessions.actor_id'),
    csrf_token_hash: readRequiredDbNonEmptyString(
      row.csrf_token_hash,
      'sessions.csrf_token_hash',
    ),
    reauthenticated_at: readNullableDbInteger(
      row.reauthenticated_at,
      'sessions.reauthenticated_at',
    ),
    last_seen_at: readRequiredDbInteger(
      row.last_seen_at,
      'sessions.last_seen_at',
    ),
    company_generation_id: readRequiredDbNonEmptyString(
      row.company_generation_id,
      'companies.generation_id',
    ),
  };
};

type CookieOptions = { token: string; maxAgeSeconds?: number };
export const getSessionCookie = ({
  token,
  maxAgeSeconds = SESSION_ABSOLUTE_TTL_MS / 1000,
}: CookieOptions): string =>
  [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    ...buildStrictCookieParts({ maxAgeSeconds, httpOnly: true }),
  ].join('; ');

export const getCsrfCookie = ({
  token,
  maxAgeSeconds = SESSION_ABSOLUTE_TTL_MS / 1000,
}: CookieOptions): string =>
  [
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(token)}`,
    ...buildStrictCookieParts({ maxAgeSeconds, httpOnly: false }),
  ].join('; ');
export const clearSessionCookie = (): string =>
  getSessionCookie({ token: '', maxAgeSeconds: 0 });
export const clearCsrfCookie = (): string =>
  getCsrfCookie({ token: '', maxAgeSeconds: 0 });
const readSessionToken = (req: ApiRequest): string =>
  parseCookies(req)[SESSION_COOKIE_NAME] || '';

const assertCsrf = (req: ApiRequest, session: AuthSessionSnapshot): void => {
  if (isSafeHttpMethod(req.method)) return;
  const token = req.headers['x-tna-csrf'] || '';
  if (!token || hashCsrfToken(token) !== session.csrf_token_hash) {
    throw new ApiError(
      403,
      '操作を確認できませんでした。画面を再読み込みしてからやり直してください',
      'csrf_invalid',
    );
  }
};

export const assertActiveSessionActor = async (
  db: DbExecutor,
  session: AuthSessionSnapshot,
): Promise<AuthSessionSnapshot> => {
  await assertSessionSnapshotCurrent(db, session);
  return session;
};

export const revokeSession = async (
  db: DbClient,
  session: AuthSessionSnapshot,
  {
    action,
    outcome = 'info',
    now = Date.now(),
    rollbackEvent = 'session_revocation_transaction_rollback_failed',
  }: {
    action: string;
    outcome?: SecurityEventEntry['outcome'];
    now?: number;
    rollbackEvent?: string;
  },
): Promise<boolean> => {
  const tx = await db.transaction('write');
  let committed = false;
  try {
    const revoked = await tx.execute({
      sql: 'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
      args: [now, session.id],
    });
    const changed = revoked.rowsAffected === 1;
    if (changed) {
      await writeSecurityEventBestEffort(tx, {
        companyId: session.company_id,
        companyGenerationId: session.company_generation_id,
        actorType: session.actor_type,
        actorId: session.actor_id,
        action,
        outcome,
      });
    }
    await tx.commit();
    committed = true;
    return changed;
  } finally {
    if (!committed) {
      await runBestEffort(rollbackEvent, () => tx.rollback(), { action });
    }
    tx.close();
  }
};

export const requireSession = async (
  db: DbClient,
  req: ApiRequest,
  {
    companyId,
    allowedActorTypes = ['host', 'user'],
    requireCsrf = true,
  }: {
    companyId?: string;
    allowedActorTypes?: readonly SessionActorType[];
    requireCsrf?: boolean;
  } = {},
): Promise<AuthSessionSnapshot> => {
  const token = readSessionToken(req);
  if (!token) throw new ApiError(401, 'ログインが必要です', 'auth_required');
  const now = Date.now();
  const result = await db.execute({
    sql: `SELECT s.id, s.company_id, s.actor_type, s.actor_id, s.csrf_token_hash,
                 s.reauthenticated_at, s.last_seen_at,
                 c.generation_id AS company_generation_id
          FROM sessions s
          INNER JOIN companies c ON c.id = s.company_id
          WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
          LIMIT 1`,
    args: [hashToken(token), now],
  });
  const session = parseAuthSessionSnapshot(result.rows[0]);
  if (!session)
    throw new ApiError(
      401,
      'ログインの有効期限が切れています。再ログインしてください',
      'session_invalid',
    );
  if (now - session.last_seen_at >= SESSION_IDLE_TTL_MS) {
    await revokeSession(db, session, {
      action: 'auth.session.idle_expired',
      outcome: 'info',
      now,
      rollbackEvent: 'session_idle_expiry_rollback_failed',
    });
    throw new ApiError(
      401,
      '長期間操作がなかったため再ログインしてください',
      'session_idle_expired',
    );
  }
  if (!allowedActorTypes.includes(session.actor_type))
    throw new ApiError(
      403,
      'この操作を行う権限がありません',
      'actor_type_forbidden',
    );
  if (companyId && session.company_id !== companyId)
    throw new ApiError(
      403,
      'この会社を操作する権限がありません',
      'company_forbidden',
    );
  await assertSessionSnapshotCurrent(db, session);
  if (requireCsrf) assertCsrf(req, session);
  if (now - session.last_seen_at > 60_000)
    await db.execute({
      sql: 'UPDATE sessions SET last_seen_at = ? WHERE id = ?',
      args: [now, session.id],
    });
  return session;
};

export const requireHostSession = (
  db: DbClient,
  req: ApiRequest,
  options: { companyId?: string; requireCsrf?: boolean } = {},
): Promise<AuthSessionSnapshot> =>
  requireSession(db, req, { ...options, allowedActorTypes: ['host'] });
