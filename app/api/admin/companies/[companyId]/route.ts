import { getManagementDb } from '../../../../../src/server/db/management';
import { getAdminDb } from '../../../../../src/server/db/admin';
import { getQueryValue, sendJson } from '../../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../../src/server/http';
import {
  assertAdminSessionCurrent,
  requireAdminSession,
} from '../../../../../src/server/admin/auth';
import {
  assertAdminOperationVerificationCurrent,
  requireAdminOperationVerification,
} from '../../../../../src/server/admin/stepUp';
import { assertValidCompanyId } from '../../../../../src/server/companyInput';
import { assertCompanyDeleteConfirmation } from '../../../../../src/server/admin/companyDeletion';
import {
  deleteCompanyFromAdmin,
  reactivateCompany,
  readAdminCompanySensitiveHostMutations,
  readCompanyAdminDetail,
  suspendCompany,
  updateCompanyFromAdmin,
} from '../../../../../src/server/admin/companies';
import {
  serializeAdminCompanyDetail,
  serializeDeletedCompanyDatabase,
} from '../../../../../src/server/admin/companyTransport';
import { retryEventDeliveryOutbox } from '../../../../../src/server/security/eventOutbox';
import { runBestEffort } from '../../../../../src/server/bestEffort';
import { parseBodyWithSchema } from '../../../../../src/server/validation/http';
import {
  adminCompanyDeleteRequestBodySchema,
  adminCompanyStatusRequestBodySchema,
  adminCompanyUpdateRequestBodySchema,
} from '../../../../../src/server/validation/adminCompanies';

const retryAdminCompanyEventsBestEffort = async (
  managementDb: ReturnType<typeof getManagementDb>,
  adminDb: ReturnType<typeof getAdminDb>,
  companyId: string,
  action: string,
): Promise<void> =>
  runBestEffort(
    'admin_company_event_outbox_retry_failed',
    () => retryEventDeliveryOutbox(managementDb, adminDb, { limit: 10 }),
    {
      source: 'app/api/admin/companies/[companyId]/route.ts',
      companyId,
      action,
    },
  );

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const adminDb = getAdminDb();
  const session = await requireAdminSession(adminDb, req, {
    requireCsrf: req.method !== 'GET',
  });
  const managementDb = getManagementDb();
  const companyId = assertValidCompanyId(getQueryValue(req.query.companyId));

  if (req.method === 'GET') {
    const company = await readCompanyAdminDetail(managementDb, companyId, {
      includeInternalGeneration: true,
    });
    sendJson(res, 200, {
      ok: true,
      company: serializeAdminCompanyDetail(company),
    });
    return;
  }

  if (req.method === 'DELETE') {
    const body = parseBodyWithSchema(req, adminCompanyDeleteRequestBodySchema);
    assertCompanyDeleteConfirmation(companyId, body);
    const verification = await requireAdminOperationVerification(
      adminDb,
      session,
      body,
      { action: 'company.delete' },
    );
    await assertAdminSessionCurrent(adminDb, session);
    await assertAdminOperationVerificationCurrent(adminDb, verification);
    const {
      adminPassword,
      mfaCode,
      expectedCompanyGenerationId,
      ...deleteBody
    } = body;
    const { deletedCompanyDatabase } = await deleteCompanyFromAdmin(
      managementDb,
      companyId,
      deleteBody,
      {
        adminDb,
        expectedCompanyGenerationId,
      },
    );
    sendJson(res, 200, {
      ok: true,
      deleted: true,
      companyId,
      deletedCompanyDatabase: serializeDeletedCompanyDatabase(
        deletedCompanyDatabase,
      ),
    });
    return;
  }

  if (req.method === 'POST') {
    const body = parseBodyWithSchema(req, adminCompanyStatusRequestBodySchema);
    const operationAction =
      body.action === 'suspend' ? 'company.suspend' : 'company.reactivate';
    const verification = await requireAdminOperationVerification(
      adminDb,
      session,
      body,
      { action: operationAction },
    );
    await assertAdminSessionCurrent(adminDb, session);
    await assertAdminOperationVerificationCurrent(adminDb, verification);
    if (body.action === 'suspend') {
      const { after } = await suspendCompany(managementDb, companyId, {
        reason: body.reason || 'admin_suspend',
        expectedCompanyGenerationId: body.expectedCompanyGenerationId,
        requireExpectedCompanyGenerationId: true,
        adminEventContext: {
          sessionId: session.id,
        },
      });
      await retryAdminCompanyEventsBestEffort(
        managementDb,
        adminDb,
        companyId,
        'suspend',
      );
      sendJson(res, 200, {
        ok: true,
        company: serializeAdminCompanyDetail(after),
      });
      return;
    }
    const { after } = await reactivateCompany(managementDb, companyId, {
      reason: body.reason || 'admin_reactivate',
      expectedCompanyGenerationId: body.expectedCompanyGenerationId,
      requireExpectedCompanyGenerationId: true,
      adminEventContext: {
        sessionId: session.id,
      },
    });
    await retryAdminCompanyEventsBestEffort(
      managementDb,
      adminDb,
      companyId,
      'reactivate',
    );
    sendJson(res, 200, {
      ok: true,
      company: serializeAdminCompanyDetail(after),
    });
    return;
  }

  const updateBody = parseBodyWithSchema(
    req,
    adminCompanyUpdateRequestBodySchema,
  );
  const requestedSensitiveHostMutations =
    readAdminCompanySensitiveHostMutations(updateBody);
  if (requestedSensitiveHostMutations.length) {
    const verification = await requireAdminOperationVerification(
      adminDb,
      session,
      updateBody,
      { action: 'company.host_credentials_update' },
    );
    await assertAdminSessionCurrent(adminDb, session);
    await assertAdminOperationVerificationCurrent(adminDb, verification);
  } else {
    await assertAdminSessionCurrent(adminDb, session);
  }
  const { adminPassword, mfaCode, ...companyUpdateBody } = updateBody;
  const company = await updateCompanyFromAdmin(
    managementDb,
    companyId,
    companyUpdateBody,
    {
      adminEventContext: {
        sessionId: session.id,
      },
    },
  );
  await retryAdminCompanyEventsBestEffort(
    managementDb,
    adminDb,
    companyId,
    'update',
  );
  sendJson(res, 200, {
    ok: true,
    company: serializeAdminCompanyDetail(company),
  });
}

import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const route = createApiRoute(handler);
export { route as GET, route as POST, route as PATCH, route as DELETE };
