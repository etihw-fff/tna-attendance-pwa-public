import { getManagementDb } from '../../../../../src/server/db/management';
import { requireSession } from '../../../../../src/server/security/auth';
import { requirePasskeyOrigin } from '../../../../../src/server/security/passkeyCeremony';
import { readPasskeyCredentialIds } from '../../../../../src/server/security/passkeyStore';
import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';
import { sendJson } from '../../../../../src/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = createApiRoute(async (req, res) => {
  requirePasskeyOrigin(req);
  const db = getManagementDb();
  const session = await requireSession(db, req);
  const ids = await readPasskeyCredentialIds(db, {
    companyId: session.company_id,
    companyGenerationId: session.company_generation_id,
    actorType: session.actor_type,
    actorId: session.actor_id,
  });
  sendJson(res, 200, {
    ok: true,
    registered: ids.length > 0,
    ...(req.query.details === '1' ? { credentialIds: ids } : {}),
  });
});
