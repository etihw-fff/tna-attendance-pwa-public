import { getManagementDb } from '../../../../src/server/db/management';
import { sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { requireHostSession } from '../../../../src/server/security/auth';
import { consumeHostSensitiveVerification } from '../../../../src/server/security/hostSensitiveVerification';
import { createHostManagedUser } from '../../../../src/server/host/userMutations';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { assertValidCompanyId } from '../../../../src/server/companyInput';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';
import { hostUserCreateRequestBodySchema } from '../../../../src/server/validation/hostMutations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getManagementDb();
  const body = parseBodyWithSchema(req, hostUserCreateRequestBodySchema);
  const companyId = assertValidCompanyId(body.companyId);
  const session = await requireHostSession(db, req, { companyId });
  await consumeHostSensitiveVerification(db, session);
  const user = await createHostManagedUser(db, {
    session,
    companyId,
    input: body,
  });
  sendJson(res, 201, { ok: true, user });
}

const route = createApiRoute(handler);
export { route as POST };
