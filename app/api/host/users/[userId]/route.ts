import { getManagementDb } from '../../../../../src/server/db/management';
import { ApiError, hasOwn, sendJson } from '../../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../../src/server/http';
import { requireHostSession } from '../../../../../src/server/security/auth';
import { consumeHostSensitiveVerification } from '../../../../../src/server/security/hostSensitiveVerification';
import {
  deactivateHostManagedUser,
  updateHostManagedUser,
} from '../../../../../src/server/host/userMutations';
import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';
import { parseBodyWithSchema } from '../../../../../src/server/validation/http';
import { hostUserUpdateRequestBodySchema } from '../../../../../src/server/validation/hostMutations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const userIdOf = (req: ApiRequest): string | undefined => {
  const userId = req.query.userId;
  return Array.isArray(userId) ? userId[0] : userId;
};

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const userId = userIdOf(req);
  if (!userId) throw new ApiError(400, 'userIdが必要です', 'user_id_required');

  const db = getManagementDb();
  const session = await requireHostSession(db, req);

  if (req.method === 'DELETE') {
    await consumeHostSensitiveVerification(db, session);
    const result = await deactivateHostManagedUser(db, { session, userId });
    sendJson(res, 200, { ok: true, ...result });
    return;
  }

  const body = parseBodyWithSchema(req, hostUserUpdateRequestBodySchema);
  const pin = hasOwn(body, 'pin') ? body.pin : null;
  if (pin !== null) await consumeHostSensitiveVerification(db, session);

  const user = await updateHostManagedUser(db, {
    session,
    userId,
    input: body,
  });
  sendJson(res, 200, { ok: true, user });
}

const route = createApiRoute(handler);
export { route as PATCH, route as DELETE };
