import { getManagementDb } from '../../../src/server/db/management';
import { ApiError, getQueryValue, sendJson } from '../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../src/server/http';
import { assertValidCompanyId } from '../../../src/server/companyInput';
import { requireSession } from '../../../src/server/security/auth';
import { isValidPeriod } from '../../../src/utils/period';
import {
  readAttendanceRecords,
  upsertAttendanceRecord,
} from '../../../src/server/attendanceRecords';
import { createApiRoute } from '../../../src/server/nextRouteAdapter';
import { parseBodyWithSchema } from '../../../src/server/validation/http';
import { attendanceRecordCreateRequestBodySchema } from '../../../src/server/validation/attendanceRecords';

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const managementDb = getManagementDb();

  if (req.method === 'GET') {
    const query = req.query;
    const companyId = assertValidCompanyId(getQueryValue(query.companyId));
    const period = getQueryValue(query.period);
    const requestedUserId = getQueryValue(query.userId);
    if (period && !isValidPeriod(period)) {
      throw new ApiError(
        400,
        'periodはYYYY-MM形式で指定してください',
        'invalid_period',
      );
    }

    const session = await requireSession(managementDb, req, {
      companyId,
      allowedActorTypes: ['host', 'user'],
    });
    const result = await readAttendanceRecords(managementDb, {
      companyId,
      period,
      requestedUserId,
      session,
    });
    sendJson(res, 200, { ok: true, ...result });
    return;
  }

  const record = parseBodyWithSchema(
    req,
    attendanceRecordCreateRequestBodySchema,
  );
  record.companyId = assertValidCompanyId(record.companyId);
  const session = await requireSession(managementDb, req, {
    companyId: record.companyId,
    allowedActorTypes: ['user'],
  });
  const result = await upsertAttendanceRecord(managementDb, {
    record,
    expectedUpdatedAt: record.expectedUpdatedAt,
    session,
  });
  sendJson(res, result.created ? 201 : 200, {
    ok: true,
    record: result.record,
  });
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const route = createApiRoute(handler);
export { route as GET, route as POST };
