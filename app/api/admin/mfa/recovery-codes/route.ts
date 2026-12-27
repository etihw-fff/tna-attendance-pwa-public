import { getAdminDb } from '../../../../../src/server/db/admin';
import { sendJson } from '../../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../../src/server/http';
import { requireAdminSession } from '../../../../../src/server/admin/auth';
import { reissueAdminRecoveryCodes } from '../../../../../src/server/admin/mfaOperations';
import { requireAdminOperationVerification } from '../../../../../src/server/admin/stepUp';
import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';
import { parseBodyWithSchema } from '../../../../../src/server/validation/http';
import { adminOperationVerificationRequestBodySchema } from '../../../../../src/server/validation/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getAdminDb();
  const session = await requireAdminSession(db, req, { requireCsrf: true });
  const body = parseBodyWithSchema(
    req,
    adminOperationVerificationRequestBodySchema,
  );
  const verification = await requireAdminOperationVerification(
    db,
    session,
    body,
    { action: 'admin.mfa.recovery_codes.reissue' },
  );
  const codes = await reissueAdminRecoveryCodes(db, session, verification);
  sendJson(res, 200, { ok: true, recoveryCodes: codes });
}
const route = createApiRoute(handler);
export { route as POST };
