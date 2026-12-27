import { ApiError } from '../http';
import type { DbClient } from '../db/types';
import {
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import {
  ADMIN_SESSION_IDLE_TTL_MS,
  assertAdminSessionCurrent,
  revokeAdminSessionRow,
  revokeOtherAdminSessions,
  type AdminSessionRow,
} from './auth';
import { writeAdminSecurityEvent } from '../security/securityEvents';
import { runBestEffort } from '../bestEffort';
import type { AdminSecuritySession } from '../../utils/securityEventContracts';

const serializeAdminSession = (
  row: Record<string, unknown>,
  currentSessionId: string,
): AdminSecuritySession => {
  const id = readRequiredDbNonEmptyString(row.id, 'admin_sessions.id');
  return {
    id,
    current: id === currentSessionId,
    expiresAt: readRequiredDbInteger(
      row.expires_at,
      'admin_sessions.expires_at',
    ),
    createdAt: readRequiredDbInteger(
      row.created_at,
      'admin_sessions.created_at',
    ),
    lastSeenAt: readRequiredDbInteger(
      row.last_seen_at,
      'admin_sessions.last_seen_at',
    ),
  };
};

export const listAdminSessions = async (
  db: DbClient,
  currentSessionId: string,
  now = Date.now(),
): Promise<AdminSecuritySession[]> => {
  const rows = (
    await db.execute({
      sql: `SELECT id, expires_at, created_at, last_seen_at
            FROM admin_sessions
            WHERE revoked_at IS NULL AND expires_at > ? AND last_seen_at > ?
            ORDER BY last_seen_at DESC`,
      args: [now, now - ADMIN_SESSION_IDLE_TTL_MS],
    })
  ).rows;
  return rows.map((row) => serializeAdminSession(row, currentSessionId));
};

export const revokeOtherAdminSessionsForAdmin = async (
  db: DbClient,
  session: AdminSessionRow,
  now = Date.now(),
): Promise<void> => {
  const tx = await db.transaction('write');
  let committed = false;
  try {
    await assertAdminSessionCurrent(tx, session, { now });
    await revokeOtherAdminSessions(tx, {
      currentSessionId: session.id,
      now,
    });
    await writeAdminSecurityEvent(tx, {
      sessionId: session.id,
      action: 'admin.sessions.revoke_others',
      outcome: 'success',
    });
    await tx.commit();
    committed = true;
  } finally {
    if (!committed) {
      await runBestEffort('admin_sessions_revoke_others_rollback_failed', () =>
        tx.rollback(),
      );
    }
    tx.close();
  }
};

export const revokeAdminSessionForAdmin = async (
  db: DbClient,
  session: AdminSessionRow,
  targetSessionId: string,
  now = Date.now(),
): Promise<void> => {
  if (targetSessionId === session.id) {
    throw new ApiError(
      400,
      '現在のSessionはLogoutボタンから終了してください',
      'cannot_revoke_current_session',
    );
  }
  const tx = await db.transaction('write');
  let committed = false;
  try {
    await assertAdminSessionCurrent(tx, session, { now });
    const changed = await revokeAdminSessionRow(tx, {
      sessionId: targetSessionId,
      now,
    });
    await writeAdminSecurityEvent(tx, {
      sessionId: session.id,
      action: 'admin.session.revoke',
      outcome: 'success',
      details: {
        targetSessionId,
        changed,
      },
    });
    await tx.commit();
    committed = true;
  } finally {
    if (!committed) {
      await runBestEffort('admin_session_revoke_rollback_failed', () =>
        tx.rollback(),
      );
    }
    tx.close();
  }
};
