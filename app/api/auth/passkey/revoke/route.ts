import { getManagementDb } from '../../../../../src/server/db/management';
import { requireSession } from '../../../../../src/server/security/auth';
import {
  clearPasskeyChallengeCookie,
  requirePasskeyOrigin,
} from '../../../../../src/server/security/passkeyCeremony';
import { revokeOwnPasskeys } from '../../../../../src/server/security/passkeyManagement';
import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';
import { sendJson } from '../../../../../src/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = createApiRoute(async (req, res) => {
  const config = requirePasskeyOrigin(req);
  const db = getManagementDb();
  const session = await requireSession(db, req);
  const ids = await revokeOwnPasskeys(db, session);
  res.setHeader('Set-Cookie', clearPasskeyChallengeCookie());
  sendJson(res, 200, {
    ok: true,
    rpId: config.rpID,
    credentialIds: ids,
  });
});
