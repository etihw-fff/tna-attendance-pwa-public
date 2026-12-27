import { getAdminDb } from '../../../../src/server/db/admin';
import { getManagementDb } from '../../../../src/server/db/management';
import { sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { requireAdminSession } from '../../../../src/server/admin/auth';
import { readAdminSecurityHistory } from '../../../../src/server/admin/securityHistory';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const adminDb = getAdminDb();
  await requireAdminSession(adminDb, req);
  const events = await readAdminSecurityHistory(adminDb, getManagementDb());
  sendJson(res, 200, { ok: true, events });
}
const route = createApiRoute(handler);
export { route as GET };
