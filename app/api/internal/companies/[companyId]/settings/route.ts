import { updateCompanySettingsFromInternalApi } from '../../../../../../src/server/internal/companyProvisioning';
import { runInternalCompanyActionRoute } from '../../../../../../src/server/internal/companyActionRoute';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = (
  request: Request,
  context: { params: Promise<{ companyId: string }> },
) =>
  runInternalCompanyActionRoute(request, context, {
    action: 'company.settings.update',
    execute: updateCompanySettingsFromInternalApi,
  });
