import { getManagementDb } from '../../../../src/server/db/management';
import { ApiError, sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { requireHostSession } from '../../../../src/server/security/auth';
import { reauthenticateHostSession } from '../../../../src/server/security/hostReauth';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';
import { pinRequestBodySchema } from '../../../../src/server/validation/auth';
import { parseBodyWithSchema } from '../../../../src/server/validation/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const db = getManagementDb();
  const session = await requireHostSession(db, req);
  const { pin } = parseBodyWithSchema(
    req,
    pinRequestBodySchema,
    () => new ApiError(400, '4桁のPINを入力してください', 'invalid_pin'),
  );
  await reauthenticateHostSession(db, session, pin);
  sendJson(res, 200, { ok: true });
}
const route = createApiRoute(handler);
export { route as POST };
