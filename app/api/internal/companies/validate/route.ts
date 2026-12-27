import { getManagementDb } from '../../../../../src/server/db/management';
import { readVerifiedInternalRequest } from '../../../../../src/server/internal/auth';
import { validateCompanyFromInternalApi } from '../../../../../src/server/internal/companyProvisioning';
import {
  internalError,
  internalJson,
} from '../../../../../src/server/internal/routeHelpers';
import { parseInternalCompanyCreateBody } from '../../../../../src/server/validation/internalCompanies';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const verified = await readVerifiedInternalRequest(request);
    const db = getManagementDb();
    const result = await validateCompanyFromInternalApi(
      db,
      parseInternalCompanyCreateBody(verified.body),
    );
    return internalJson(result, { status: 200 });
  } catch (error) {
    return internalError(error);
  }
}
