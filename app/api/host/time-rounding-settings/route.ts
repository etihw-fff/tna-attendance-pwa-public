import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import {
  readHostSettingsPatchContext,
  sendHostSettingsJson,
} from '../../../../src/server/host/settingsRoute';
import { updateHostTimeRoundingMinutes } from '../../../../src/server/host/companyFeatureSettings';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { normalizeCompanyTimeRoundingMinutes } from '../../../../src/server/companySettingsNormalization';
import { hostTimeRoundingSettingsRequestBodySchema } from '../../../../src/server/validation/hostMutations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const { body, companyId, db, session } = await readHostSettingsPatchContext(
    req,
    hostTimeRoundingSettingsRequestBodySchema,
  );
  const timeRoundingMinutes = normalizeCompanyTimeRoundingMinutes(
    body.timeRoundingMinutes,
  );
  await updateHostTimeRoundingMinutes(
    db,
    companyId,
    session,
    timeRoundingMinutes,
  );
  sendHostSettingsJson(res, { settings: { timeRoundingMinutes } });
}

const route = createApiRoute(handler);
export { route as PATCH };
