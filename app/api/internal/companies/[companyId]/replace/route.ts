import { replaceCompanyFromInternalApi } from '../../../../../../src/server/internal/companyProvisioning';
import { runInternalCompanyActionRoute } from '../../../../../../src/server/internal/companyActionRoute';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = (
  request: Request,
  context: { params: Promise<{ companyId: string }> },
) =>
  runInternalCompanyActionRoute(request, context, {
    action: 'company.replace',
    execute: replaceCompanyFromInternalApi,
    successStatus: 201,
  });
