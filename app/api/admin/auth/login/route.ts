import { getAdminDb } from '../../../../../src/server/db/admin';
import { sendJson } from '../../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../../src/server/http';
import {
  getAdminCsrfCookieOptions,
  getAdminSessionCookieOptions,
} from '../../../../../src/server/admin/auth';
import { performAdminLogin } from '../../../../../src/server/admin/login';
import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';
import { adminLoginRequestBodySchema } from '../../../../../src/server/validation/adminAuth';
import { parseBodyWithSchema } from '../../../../../src/server/validation/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = parseBodyWithSchema(req, adminLoginRequestBodySchema);
  const result = await performAdminLogin(getAdminDb(), body);
  if (result.kind === 'mfa_setup_required') {
    sendJson(res, 200, {
      ok: true,
      mfaSetupRequired: true,
      setupSecret: result.setupSecret,
    });
    return;
  }
  if (result.kind === 'mfa_required') {
    sendJson(res, 200, { ok: true, mfaRequired: true });
    return;
  }
  res.setHeader('Set-Cookie', [
    getAdminSessionCookieOptions({ token: result.session.token }),
    getAdminCsrfCookieOptions({ token: result.session.csrfToken }),
  ]);
  sendJson(res, 200, {
    ok: true,
    recoveryCodes: result.recoveryCodes,
  });
}
const route = createApiRoute(handler);
export { route as POST };
