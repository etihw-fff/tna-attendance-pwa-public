import { getManagementDb } from '../../../../../../src/server/db/management';
import {
  getSessionCookie,
  getCsrfCookie,
} from '../../../../../../src/server/security/auth';
import {
  finishPasskeyAuthentication,
  clearPasskeyChallengeCookie,
  requirePasskeyOrigin,
} from '../../../../../../src/server/security/passkeyCeremony';
import { parseBodyWithSchema } from '../../../../../../src/server/validation/http';
import { passkeyAuthenticationBodySchema } from '../../../../../../src/server/validation/passkey';
import { createApiRoute } from '../../../../../../src/server/nextRouteAdapter';
import { sendJson } from '../../../../../../src/server/http';
import type {
  ApiRequest,
  ApiResponse,
} from '../../../../../../src/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  requirePasskeyOrigin(req);
  res.setHeader('Set-Cookie', clearPasskeyChallengeCookie());
  const response = parseBodyWithSchema(req, passkeyAuthenticationBodySchema);
  const { session, payload } = await finishPasskeyAuthentication(
    getManagementDb(),
    req,
    response,
  );
  res.setHeader('Set-Cookie', [
    clearPasskeyChallengeCookie(),
    getSessionCookie({ token: session.token }),
    getCsrfCookie({ token: session.csrfToken }),
  ]);
  sendJson(res, 200, { ok: true, session: payload });
}

export const POST = createApiRoute(handler);
