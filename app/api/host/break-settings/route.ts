import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import {
  readHostSettingsPatchContext,
  sendHostSettingsJson,
} from '../../../../src/server/host/settingsRoute';
import { updateHostBreakSettings } from '../../../../src/server/host/breakSettings';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { hostBreakSettingsRequestBodySchema } from '../../../../src/server/validation/hostMutations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const { body, companyId, db, session } = await readHostSettingsPatchContext(
    req,
    hostBreakSettingsRequestBodySchema,
  );
  const settings = await updateHostBreakSettings(db, companyId, session, body);
  sendHostSettingsJson(res, { settings });
}
const route = createApiRoute(handler);
export { route as PATCH };
