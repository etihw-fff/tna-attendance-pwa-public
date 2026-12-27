import { getAdminDb } from '../../../../src/server/db/admin';
import { getManagementDb } from '../../../../src/server/db/management';
import { ApiError, getQueryValue, sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import {
  assertAdminSessionCurrent,
  requireAdminSession,
} from '../../../../src/server/admin/auth';
import {
  readAdminOperationsHealth,
  readAdminOperationsSection,
} from '../../../../src/server/admin/operations';
import { runMaintenance } from '../../../../src/server/maintenance';
import { writeAdminSecurityEvent } from '../../../../src/server/security/securityEvents';
import {
  assertAdminOperationVerificationCurrent,
  requireAdminOperationVerification,
} from '../../../../src/server/admin/stepUp';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';
import { adminOperationsRequestBodySchema } from '../../../../src/server/validation/adminAuth';
import { isAdminOperationsSection } from '../../../../src/utils/adminOperationsContract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const adminDb = getAdminDb();
  const session = await requireAdminSession(adminDb, req, {
    requireCsrf: req.method !== 'GET',
  });
  const managementDb = getManagementDb();
  if (req.method === 'GET') {
    const section = getQueryValue(req.query.section);
    if (section) {
      if (!isAdminOperationsSection(section)) {
        throw new ApiError(
          400,
          '再読み込み対象が不正です',
          'invalid_operations_section',
        );
      }
      sendJson(res, 200, {
        ok: true,
        ...(await readAdminOperationsSection(managementDb, section)),
      });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      health: await readAdminOperationsHealth(managementDb),
    });
    return;
  }
  const body = parseBodyWithSchema(req, adminOperationsRequestBodySchema);
  const verification = await requireAdminOperationVerification(
    adminDb,
    session,
    body,
    { action: `admin.operations.${body.action}` },
  );
  await assertAdminSessionCurrent(adminDb, session);
  await assertAdminOperationVerificationCurrent(adminDb, verification);
  await writeAdminSecurityEvent(adminDb, {
    sessionId: session.id,
    action: 'admin.operations.run_maintenance',
    outcome: 'info',
    details: { phase: 'started' },
  });
  const result = await runMaintenance();
  sendJson(res, 200, {
    ok: true,
    result: {
      ok: result.ok,
      status: result.status,
      failures: result.failures,
      warnings: result.warnings,
    },
  });
}
const route = createApiRoute(handler);
export { route as GET, route as POST };
