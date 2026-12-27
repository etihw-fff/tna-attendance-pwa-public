import { getManagementDb } from '../../../../src/server/db/management';
import { sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { requireHostSession } from '../../../../src/server/security/auth';
import { consumeHostSensitiveVerification } from '../../../../src/server/security/hostSensitiveVerification';
import { assertValidCompanyId } from '../../../../src/server/companyInput';
import {
  hasHostCompanySensitiveMutation,
  updateHostCompanySettings,
} from '../../../../src/server/host/settings';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';
import { hostCompanySettingsRequestBodySchema } from '../../../../src/server/validation/hostMutations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getManagementDb();
  const body = parseBodyWithSchema(req, hostCompanySettingsRequestBodySchema);
  const currentCompanyId = assertValidCompanyId(body.currentCompanyId);
  const session = await requireHostSession(db, req, {
    companyId: currentCompanyId,
  });
  if (
    hasHostCompanySensitiveMutation({
      currentCompanyId: session.company_id,
      input: body,
    })
  ) {
    await consumeHostSensitiveVerification(db, session);
  }
  const result = await updateHostCompanySettings(db, {
    session,
    input: body,
  });
  sendJson(res, 200, result);
}

const route = createApiRoute(handler);
export { route as PATCH };
