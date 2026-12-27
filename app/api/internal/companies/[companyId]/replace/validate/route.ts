import { getManagementDb } from '../../../../../../../src/server/db/management';
import { readVerifiedInternalRequest } from '../../../../../../../src/server/internal/auth';
import { validateCompanyReplacementFromInternalApi } from '../../../../../../../src/server/internal/companyProvisioning';
import { assertValidCompanyId } from '../../../../../../../src/server/companyInput';
import {
  internalError,
  internalJson,
} from '../../../../../../../src/server/internal/routeHelpers';
import { parseInternalCompanyReplaceValidationBody } from '../../../../../../../src/server/validation/internalCompanies';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ companyId: string }> },
) {
  try {
    const params = await context.params;
    const companyId = assertValidCompanyId(params.companyId);
    const verified = await readVerifiedInternalRequest(request);
    const db = getManagementDb();
    const result = await validateCompanyReplacementFromInternalApi(
      db,
      companyId,
      parseInternalCompanyReplaceValidationBody(verified.body),
    );
    return internalJson(result, { status: 200 });
  } catch (error) {
    return internalError(error);
  }
}
