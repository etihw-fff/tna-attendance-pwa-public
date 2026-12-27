import { getQueryValue, sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { readHostDashboard } from '../../../../src/server/host/dashboard';
import { assertValidCompanyId } from '../../../../src/server/companyInput';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const query = req.query;
  const companyId = assertValidCompanyId(getQueryValue(query.companyId));
  const period = getQueryValue(query.period);
  const dashboard = await readHostDashboard(req, { companyId, period });
  sendJson(res, 200, dashboard);
}

import { createApiRoute } from '../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const route = createApiRoute(handler);
export { route as GET };
