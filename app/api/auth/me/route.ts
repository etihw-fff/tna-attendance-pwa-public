import { getManagementDb } from '../../../../src/server/db/management';
import { sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { requireSession } from '../../../../src/server/security/auth';
import { readCurrentSessionPayload } from '../../../../src/server/security/loginSession';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getManagementDb();
  const session = await requireSession(db, req, { requireCsrf: false });
  sendJson(res, 200, {
    ok: true,
    session: await readCurrentSessionPayload(db, session),
  });
}
const route = createApiRoute(handler);
export { route as GET };
