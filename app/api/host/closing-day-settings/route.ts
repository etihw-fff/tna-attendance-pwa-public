import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import {
  readHostSettingsPatchContext,
  sendHostSettingsJson,
} from '../../../../src/server/host/settingsRoute';
import { updateHostClosingDay } from '../../../../src/server/host/companyFeatureSettings';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { normalizeCompanyClosingDay } from '../../../../src/server/companySettingsNormalization';
import { hostClosingDaySettingsRequestBodySchema } from '../../../../src/server/validation/hostMutations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const { body, companyId, db, session } = await readHostSettingsPatchContext(
    req,
    hostClosingDaySettingsRequestBodySchema,
  );
  const closingDay = normalizeCompanyClosingDay(body.closingDay);
  await updateHostClosingDay(db, companyId, session, closingDay);
  sendHostSettingsJson(res, { settings: { closingDay } });
}

const route = createApiRoute(handler);
export { route as PATCH };
