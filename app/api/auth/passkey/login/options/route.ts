import { beginPasskeyAuthentication } from '../../../../../../src/server/security/passkeyCeremony';
import { createApiRoute } from '../../../../../../src/server/nextRouteAdapter';
import { sendJson } from '../../../../../../src/server/http';
import type {
  ApiRequest,
  ApiResponse,
} from '../../../../../../src/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const result = await beginPasskeyAuthentication(req);
  res.setHeader('Set-Cookie', result.cookie);
  sendJson(res, 200, { ok: true, options: result.options });
}

export const POST = createApiRoute(handler);
