import { getManagementDb } from '../../../../../../src/server/db/management';
import { requireSession } from '../../../../../../src/server/security/auth';
import {
  beginPasskeyRegistration,
  requirePasskeyOrigin,
} from '../../../../../../src/server/security/passkeyCeremony';
import { parseBodyWithSchema } from '../../../../../../src/server/validation/http';
import { passkeyGrantBodySchema } from '../../../../../../src/server/validation/passkey';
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
  const db = getManagementDb();
  const session = await requireSession(db, req);
  const { grant } = parseBodyWithSchema(req, passkeyGrantBodySchema);
  const result = await beginPasskeyRegistration(db, req, session, grant);
  res.setHeader('Set-Cookie', result.cookie);
  sendJson(res, 200, { ok: true, options: result.options });
}

export const POST = createApiRoute(handler);
