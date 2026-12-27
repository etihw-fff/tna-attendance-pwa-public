import { z } from 'zod';
import { getManagementDb } from '../../../src/server/db/management';
import { ApiError, sendJson } from '../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../src/server/http';
import { assertValidCompanyId } from '../../../src/server/companyInput';
import { requireHostSession } from '../../../src/server/security/auth';
import { createHostExportLog } from '../../../src/server/host/exportLogs';
import { isValidPeriod } from '../../../src/utils/period';
import { parseBodyWithSchema } from '../../../src/server/validation/http';
import { createApiRoute } from '../../../src/server/nextRouteAdapter';

const exportLogRequestBodySchema = z.discriminatedUnion('exportType', [
  z
    .object({
      companyId: z.string(),
      period: z.string(),
      exportType: z.literal('records'),
      targetUserId: z.string(),
    })
    .strict(),
  z
    .object({
      companyId: z.string(),
      period: z.string(),
      exportType: z.literal('summary'),
    })
    .strict(),
]);

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = parseBodyWithSchema(req, exportLogRequestBodySchema);
  const companyId = assertValidCompanyId(body.companyId);
  const period = body.period;
  if (!isValidPeriod(period))
    throw new ApiError(
      400,
      'periodはYYYY-MM形式で指定してください',
      'invalid_period',
    );
  const targetUserId =
    body.exportType === 'records' ? body.targetUserId.trim() : null;
  if (body.exportType === 'records' && !targetUserId)
    throw new ApiError(
      400,
      'user別CSVの対象userが必要です',
      'export_target_user_required',
    );
  const managementDb = getManagementDb();
  const session = await requireHostSession(managementDb, req, { companyId });
  try {
    const exportLog = await createHostExportLog(managementDb, {
      companyId,
      period,
      exportType: body.exportType,
      targetUserId,
      session,
    });
    sendJson(res, 201, { ok: true, exportLog });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'host_export_log_create_failed',
        companyId,
        period,
        exportType: body.exportType,
        targetUserId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    throw error;
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const route = createApiRoute(handler);
export { route as POST };
