import { getManagementDb } from '../../../../src/server/db/management';
import { getAdminDb } from '../../../../src/server/db/admin';
import {
  requireAdminSession,
  assertAdminSessionCurrent,
} from '../../../../src/server/admin/auth';
import {
  requireAdminOperationVerification,
  assertAdminOperationVerificationCurrent,
} from '../../../../src/server/admin/stepUp';
import { requirePasskeyOrigin } from '../../../../src/server/security/passkeyCeremony';
import { manageHostPasskeys } from '../../../../src/server/security/passkeyManagement';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';
import { adminPasskeyManagementBodySchema } from '../../../../src/server/validation/passkey';
import { sendJson } from '../../../../src/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = createApiRoute(async (req, res) => {
  requirePasskeyOrigin(req);
  const adminDb = getAdminDb();
  const session = await requireAdminSession(adminDb, req, {
    requireCsrf: true,
  });
  const body = parseBodyWithSchema(req, adminPasskeyManagementBodySchema);
  const verification = await requireAdminOperationVerification(
    adminDb,
    session,
    body,
    {
      action: 'auth.passkey.' + body.action,
    },
  );
  await assertAdminSessionCurrent(adminDb, session);
  await assertAdminOperationVerificationCurrent(adminDb, verification);
  const grant = await manageHostPasskeys(
    getManagementDb(),
    {
      companyId: body.companyId,
      companyGenerationId: body.companyGenerationId,
      hostId: body.hostId,
    },
    body.action,
  );
  sendJson(res, 200, { ok: true, grant });
});
