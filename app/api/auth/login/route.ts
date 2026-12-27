import { getManagementDb } from '../../../../src/server/db/management';
import { ApiError, sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import {
  getCsrfCookie,
  getSessionCookie,
} from '../../../../src/server/security/auth';
import {
  authenticateLogin,
  invalidLoginCredentials,
} from '../../../../src/server/security/loginSession';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { loginRequestBodySchema } from '../../../../src/server/validation/auth';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const { loginName, pin } = parseBodyWithSchema(
    req,
    loginRequestBodySchema,
    (error) =>
      error.issues.some((issue) => issue.path[0] === 'pin')
        ? new ApiError(400, '4桁のPINを入力してください', 'invalid_pin')
        : invalidLoginCredentials(),
  );
  const { session, payload } = await authenticateLogin(getManagementDb(), {
    loginName,
    pin,
  });
  res.setHeader('Set-Cookie', [
    getSessionCookie({ token: session.token }),
    getCsrfCookie({ token: session.csrfToken }),
  ]);
  sendJson(res, 200, { ok: true, session: payload });
}
const route = createApiRoute(handler);
export { route as POST };
