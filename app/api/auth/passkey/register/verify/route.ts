import { getManagementDb } from '../../../../../../src/server/db/management';
import { requireSession } from '../../../../../../src/server/security/auth';
import {
  finishPasskeyRegistration,
  clearPasskeyChallengeCookie,
  requirePasskeyOrigin,
} from '../../../../../../src/server/security/passkeyCeremony';
import { parseBodyWithSchema } from '../../../../../../src/server/validation/http';
import { passkeyRegistrationBodySchema } from '../../../../../../src/server/validation/passkey';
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
  const db = getManagementDb();
  const session = await requireSession(db, req);
  const response = parseBodyWithSchema(req, passkeyRegistrationBodySchema);
  await finishPasskeyRegistration(db, req, session, response);
  sendJson(res, 200, { ok: true });
}

export const POST = createApiRoute(handler);
