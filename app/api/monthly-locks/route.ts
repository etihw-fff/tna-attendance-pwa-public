import { z } from 'zod';
import { getManagementDb } from '../../../src/server/db/management';
import { ApiError, getQueryValue, sendJson } from '../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../src/server/http';
import { assertValidCompanyId } from '../../../src/server/companyInput';
import { requireHostSession } from '../../../src/server/security/auth';
import { setHostMonthlyLockState } from '../../../src/server/host/monthlyLockOperations';
import { isValidPeriod } from '../../../src/utils/period';
import { parseBodyWithSchema } from '../../../src/server/validation/http';
import { createApiRoute } from '../../../src/server/nextRouteAdapter';

const monthlyLockPostBodySchema = z
  .object({ companyId: z.string(), period: z.string() })
  .strict();
const getRequestParams = (req: ApiRequest) => {
  if (req.method === 'POST') {
    const body = parseBodyWithSchema(req, monthlyLockPostBodySchema);
    return {
      companyId: assertValidCompanyId(body.companyId),
      period: body.period,
    };
  }
  return {
    companyId: assertValidCompanyId(getQueryValue(req.query.companyId)),
    period: getQueryValue(req.query.period),
  };
};

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const { companyId, period } = getRequestParams(req);
  if (!isValidPeriod(period))
    throw new ApiError(
      400,
      'periodはYYYY-MM形式で指定してください',
      'invalid_period',
    );
  const managementDb = getManagementDb();
  const session = await requireHostSession(managementDb, req, { companyId });
  const lock = await setHostMonthlyLockState(managementDb, {
    companyId,
    period,
    locked: req.method === 'POST',
    session,
  });
  sendJson(res, 200, { ok: true, lock });
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const route = createApiRoute(handler);
export { route as POST, route as DELETE };
