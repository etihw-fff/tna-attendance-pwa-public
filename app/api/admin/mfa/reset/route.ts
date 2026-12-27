import { getAdminDb } from '../../../../../src/server/db/admin';
import { sendJson } from '../../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../../src/server/http';
import {
  clearAdminCsrfCookie,
  clearAdminSessionCookie,
  requireAdminSession,
} from '../../../../../src/server/admin/auth';
import { resetVerifiedAdminMfa } from '../../../../../src/server/admin/mfaOperations';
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
    { action: 'admin.mfa.reset' },
  );
  await resetVerifiedAdminMfa(db, session, verification);
  res.setHeader('Set-Cookie', [
    clearAdminSessionCookie(),
    clearAdminCsrfCookie(),
  ]);
  sendJson(res, 200, { ok: true });
}
const route = createApiRoute(handler);
export { route as POST };
