import { getManagementDb } from '../../../../src/server/db/management';
import { readVerifiedInternalRequest } from '../../../../src/server/internal/auth';
import {
  provisionCompanyFromInternalApi,
  recoverInternalCompanyOperation,
} from '../../../../src/server/internal/companyProvisioning';
import {
  internalError,
  internalJson,
} from '../../../../src/server/internal/routeHelpers';
import { runLoggedInternalOperation } from '../../../../src/server/internal/requestLog';
import { parseInternalCompanyCreateBody } from '../../../../src/server/validation/internalCompanies';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const verified = await readVerifiedInternalRequest(request);
    const db = getManagementDb();
    const body = parseInternalCompanyCreateBody(verified.body);
    const companyId = body.companyId;
    const result = await runLoggedInternalOperation(db, {
      requestId: verified.requestId,
      action: 'company.create',
      companyId,
      method: verified.method,
      path: verified.path,
      requestHash: verified.requestHash,
      requestJson: verified.rawBody,
      execute: (operationContext) =>
        provisionCompanyFromInternalApi(db, body, operationContext),
      recover: (recoveryInput) =>
        recoverInternalCompanyOperation(db, {
          action: 'company.create',
          companyId,
          companyGenerationId: recoveryInput.companyGenerationId,
          body,
        }),
    });
    return internalJson(result.response, {
      status: result.alreadyProcessed ? 200 : 201,
    });
  } catch (error) {
    return internalError(error);
  }
}
