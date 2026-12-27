import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import {
  readHostSettingsPatchContext,
  sendHostSettingsJson,
} from '../../../../src/server/host/settingsRoute';
import { updateHostOvertimePolicy } from '../../../../src/server/host/overtimeSettings';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { hostOvertimeSettingsRequestBodySchema } from '../../../../src/server/validation/hostMutations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const { body, companyId, db, session } = await readHostSettingsPatchContext(
    req,
    hostOvertimeSettingsRequestBodySchema,
  );
  const settings = await updateHostOvertimePolicy(db, companyId, session, body);
  sendHostSettingsJson(res, { settings });
}

const route = createApiRoute(handler);
export { route as PATCH };
