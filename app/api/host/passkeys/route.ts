import { getManagementDb } from '../../../../src/server/db/management';
import { requireHostSession } from '../../../../src/server/security/auth';
import { requirePasskeyOrigin } from '../../../../src/server/security/passkeyCeremony';
import { manageUserPasskeys } from '../../../../src/server/security/passkeyManagement';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';
import { hostPasskeyManagementBodySchema } from '../../../../src/server/validation/passkey';
import { sendJson } from '../../../../src/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = createApiRoute(async (req, res) => {
  requirePasskeyOrigin(req);
  const db = getManagementDb();
  const session = await requireHostSession(db, req);
  const { userId, action } = parseBodyWithSchema(
    req,
    hostPasskeyManagementBodySchema,
  );
  const grant = await manageUserPasskeys(db, session, userId, action);
  sendJson(res, 200, { ok: true, grant });
});
