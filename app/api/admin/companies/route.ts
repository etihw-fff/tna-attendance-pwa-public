import { getManagementDb } from '../../../../src/server/db/management';
import { getAdminDb } from '../../../../src/server/db/admin';
import { sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import {
  assertAdminSessionCurrent,
  requireAdminSession,
} from '../../../../src/server/admin/auth';
import {
  assertAdminOperationVerificationCurrent,
  requireAdminOperationVerification,
} from '../../../../src/server/admin/stepUp';
import {
  createCompanyFromAdmin,
  listAdminCompanies,
} from '../../../../src/server/admin/companies';
import { serializeAdminCompanyListItem } from '../../../../src/server/admin/companyTransport';
import { retryEventDeliveryOutbox } from '../../../../src/server/security/eventOutbox';
import { runBestEffort } from '../../../../src/server/bestEffort';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';
import { adminCompanyCreateRequestBodySchema } from '../../../../src/server/validation/adminCompanies';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const adminDb = getAdminDb();
  const session = await requireAdminSession(adminDb, req, {
    requireCsrf: req.method !== 'GET',
  });
  const managementDb = getManagementDb();

  if (req.method === 'GET') {
    const companies = await listAdminCompanies(managementDb);
    sendJson(res, 200, {
      ok: true,
      companies: companies.map(serializeAdminCompanyListItem),
    });
    return;
  }

  const body = parseBodyWithSchema(req, adminCompanyCreateRequestBodySchema);
  const verification = await requireAdminOperationVerification(
    adminDb,
    session,
    body,
    { action: 'company.create_host_credentials' },
  );
  await assertAdminSessionCurrent(adminDb, session);
  await assertAdminOperationVerificationCurrent(adminDb, verification);
  const { adminPassword, mfaCode, ...companyBody } = body;
  const company = await createCompanyFromAdmin(managementDb, companyBody, {
    adminEventContext: {
      sessionId: session.id,
    },
  });
  await runBestEffort(
    'admin_company_event_outbox_retry_failed',
    () => retryEventDeliveryOutbox(managementDb, adminDb, { limit: 10 }),
    {
      source: 'app/api/admin/companies/route.ts',
      companyId: company.id,
      action: 'create',
    },
  );
  sendJson(res, 201, { ok: true, company: { id: company.id } });
}

import { createApiRoute } from '../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const route = createApiRoute(handler);
export { route as GET, route as POST };
