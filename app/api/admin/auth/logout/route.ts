import { getAdminDb } from '../../../../../src/server/db/admin';
import { ApiError, sendJson } from '../../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../../src/server/http';
import {
  clearAdminCsrfCookie,
  clearAdminSessionCookie,
  requireAdminSession,
  revokeAdminSession,
} from '../../../../../src/server/admin/auth';
import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const canClearStaleSession = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 401;

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getAdminDb();
  let session: Awaited<ReturnType<typeof requireAdminSession>> | null = null;
  try {
    session = await requireAdminSession(db, req, { requireCsrf: true });
  } catch (error) {
    if (!canClearStaleSession(error)) throw error;
  }

  if (session) {
    await revokeAdminSession(db, {
      sessionId: session.id,
      action: 'admin.logout',
    });
  }
  res.setHeader('Set-Cookie', [
    clearAdminSessionCookie(),
    clearAdminCsrfCookie(),
  ]);
  sendJson(res, 200, { ok: true });
}

const route = createApiRoute(handler);
export { route as POST };
