import { getAdminDb } from '../../../../src/server/db/admin';
import { sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { requireAdminSession } from '../../../../src/server/admin/auth';
import {
  listAdminSessions,
  revokeAdminSessionForAdmin,
  revokeOtherAdminSessionsForAdmin,
} from '../../../../src/server/admin/sessionManagement';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';
import {
  adminSessionRevokeRequestBodySchema,
  adminSessionsActionRequestBodySchema,
} from '../../../../src/server/validation/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getAdminDb();
  const session = await requireAdminSession(db, req, {
    requireCsrf: req.method !== 'GET',
  });
  if (req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      sessions: await listAdminSessions(db, session.id),
    });
    return;
  }
  if (req.method === 'POST') {
    parseBodyWithSchema(req, adminSessionsActionRequestBodySchema);
    await revokeOtherAdminSessionsForAdmin(db, session);
    sendJson(res, 200, { ok: true });
    return;
  }
  const body = parseBodyWithSchema(req, adminSessionRevokeRequestBodySchema);
  await revokeAdminSessionForAdmin(db, session, body.sessionId);
  sendJson(res, 200, { ok: true });
}
const route = createApiRoute(handler);
export { route as GET, route as POST, route as DELETE };
