import { getManagementDb } from '../../../../src/server/db/management';
import { ApiError, sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import {
  clearCsrfCookie,
  clearSessionCookie,
  requireSession,
  revokeSession,
} from '../../../../src/server/security/auth';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const canClearStaleSession = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 401;

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getManagementDb();
  let session: Awaited<ReturnType<typeof requireSession>> | null = null;
  try {
    session = await requireSession(db, req);
  } catch (error) {
    if (!canClearStaleSession(error)) throw error;
  }

  if (session) {
    await revokeSession(db, session, {
      action: 'auth.logout',
      outcome: 'success',
      rollbackEvent: 'auth_logout_transaction_rollback_failed',
    });
  }
  res.setHeader('Set-Cookie', [clearSessionCookie(), clearCsrfCookie()]);
  sendJson(res, 200, { ok: true });
}

const route = createApiRoute(handler);
export { route as POST };
