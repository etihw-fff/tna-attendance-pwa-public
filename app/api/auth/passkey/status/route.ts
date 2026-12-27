import { readPasskeyConfiguration } from '../../../../../src/server/security/passkeyChallenge';
import { createApiRoute } from '../../../../../src/server/nextRouteAdapter';
import { sendJson } from '../../../../../src/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = createApiRoute((_req, res) => {
  sendJson(res, 200, {
    ok: true,
    enabled: readPasskeyConfiguration() !== null,
  });
});
