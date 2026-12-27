import { getManagementDb } from '../db/management';
import type { DbClient } from '../db/types';
import { readVerifiedInternalRequest } from './auth';
import { recoverInternalCompanyOperation } from './companyProvisioning';
import type { InternalCompanyResponse } from './companyOperationContracts';
import { internalError, internalJson } from './routeHelpers';
import { runLoggedInternalOperation } from './requestLog';
import type { RequestOperationContext } from './requestLog';
import { assertValidCompanyId } from '../companyInput';
import { normalizeCompanyGenerationId } from '../companyGeneration';
import { parseInternalCompanyActionBody } from '../validation/internalCompanies';
import type {
  InternalCompanyAction,
  InternalCompanyActionBody,
} from '../validation/internalCompanies';

type RouteContext = {
  params: Promise<{ companyId: string }> | { companyId: string };
};
type ExecuteCallback<A extends InternalCompanyAction> = (
  db: DbClient,
  companyId: string,
  body: InternalCompanyActionBody<A>,
  operationContext: RequestOperationContext,
) => InternalCompanyResponse | Promise<InternalCompanyResponse>;

export const runInternalCompanyActionRoute = async <
  A extends InternalCompanyAction,
>(
  request: Request,
  context: RouteContext,
  {
    action,
    execute,
    successStatus = 200,
    getDb = getManagementDb,
  }: {
    action: A;
    execute: ExecuteCallback<A>;
    successStatus?: number;
    getDb?: () => DbClient;
  },
): Promise<Response> => {
  try {
    const params = await context.params;
    const companyId = assertValidCompanyId(params.companyId);
    const verified = await readVerifiedInternalRequest(request);
    const body = parseInternalCompanyActionBody(action, verified.body);
    const db = getDb();
    const expectedCompanyGenerationId = normalizeCompanyGenerationId(
      body.companyGenerationId,
    );
    const result = await runLoggedInternalOperation(db, {
      requestId: verified.requestId,
      action,
      companyId,
      companyGenerationId: expectedCompanyGenerationId,
      method: verified.method,
      path: verified.path,
      requestHash: verified.requestHash,
      requestJson: verified.rawBody,
      execute: (operationContext) =>
        execute(db, companyId, body, operationContext),
      recover: ({ companyGenerationId }) =>
        recoverInternalCompanyOperation(db, {
          action,
          companyId,
          companyGenerationId:
            companyGenerationId || expectedCompanyGenerationId,
          body,
        }),
    });
    return internalJson(result.response, {
      status: result.alreadyProcessed ? 200 : successStatus,
    });
  } catch (error) {
    return internalError(error);
  }
};
