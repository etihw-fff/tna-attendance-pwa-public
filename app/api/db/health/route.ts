import { getAdminDb } from '../../../../src/server/db/admin';
import { assertDatabaseConnectionHealthy } from '../../../../src/server/db/health';
import { getManagementDb } from '../../../../src/server/db/management';
import { sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(_req: ApiRequest, res: ApiResponse): Promise<void> {
  await Promise.all([
    assertDatabaseConnectionHealthy(getAdminDb()),
    assertDatabaseConnectionHealthy(getManagementDb()),
  ]);
  sendJson(res, 200, { ok: true, status: 'live' });
}
const route = createApiRoute(handler);
export { route as GET };
