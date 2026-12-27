import { getManagementDb } from '../../../../../../src/server/db/management';
import { ApiError, sendJson } from '../../../../../../src/server/http';
import type {
  ApiRequest,
  ApiResponse,
} from '../../../../../../src/server/http';
import { requireHostSession } from '../../../../../../src/server/security/auth';
import { consumeHostSensitiveVerification } from '../../../../../../src/server/security/hostSensitiveVerification';
import { revealHostManagedUserPin } from '../../../../../../src/server/host/userPin';
import { createApiRoute } from '../../../../../../src/server/nextRouteAdapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const userId = req.query.userId;
  const id = Array.isArray(userId) ? userId[0] : userId;
  if (!id) {
    throw new ApiError(400, 'userIdが必要です', 'user_id_required');
  }
  const db = getManagementDb();
  const session = await requireHostSession(db, req);
  await consumeHostSensitiveVerification(db, session);
  const pin = await revealHostManagedUserPin(db, session, id);
  sendJson(res, 200, { ok: true, pin });
}

const route = createApiRoute(handler);
export { route as POST };
