import { getAdminDb } from '../../../../../src/server/db/admin';
import { sendJson } from '../../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../../src/server/http';
import { requireAdminSession } from '../../../../../src/server/admin/auth';
import { changeAdminPassword } from '../../../../../src/server/admin/passwordChange';
import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';
import { adminPasswordChangeRequestBodySchema } from '../../../../../src/server/validation/adminAuth';
import { parseBodyWithSchema } from '../../../../../src/server/validation/http';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getAdminDb();
  const session = await requireAdminSession(db, req, { requireCsrf: true });
  const body = parseBodyWithSchema(req, adminPasswordChangeRequestBodySchema);
  await changeAdminPassword(db, session, body);
  sendJson(res, 200, { ok: true });
}
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const route = createApiRoute(handler);
export { route as POST };
