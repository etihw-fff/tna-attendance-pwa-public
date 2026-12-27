import { getManagementDb } from '../../../../src/server/db/management';
import { ApiError, getQueryValue, sendJson } from '../../../../src/server/http';
import type { ApiRequest, ApiResponse } from '../../../../src/server/http';
import { assertValidCompanyId } from '../../../../src/server/companyInput';
import { requireSession } from '../../../../src/server/security/auth';
import { deleteAttendanceRecord } from '../../../../src/server/attendanceRecords';
import { createApiRoute } from '../../../../src/server/nextRouteAdapter';

const getRecordId = (req: ApiRequest): string | undefined => {
  const recordId = req.query.recordId;
  return Array.isArray(recordId) ? recordId[0] : recordId;
};

async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const recordId = getRecordId(req);
  if (!recordId)
    throw new ApiError(400, 'recordIdが必要です', 'record_id_required');

  const companyId = assertValidCompanyId(getQueryValue(req.query.companyId));
  const expectedUpdatedAtValue = getQueryValue(req.query.expectedUpdatedAt);
  const expectedUpdatedAt = Number(expectedUpdatedAtValue);
  if (
    !expectedUpdatedAtValue ||
    !Number.isSafeInteger(expectedUpdatedAt) ||
    expectedUpdatedAt < 0
  ) {
    throw new ApiError(
      400,
      'expectedUpdatedAtが不正です',
      'invalid_expected_updated_at',
    );
  }
  const managementDb = getManagementDb();
  const session = await requireSession(managementDb, req, {
    companyId,
    allowedActorTypes: ['user'],
  });
  const result = await deleteAttendanceRecord(managementDb, {
    companyId,
    recordId,
    expectedUpdatedAt,
    session,
  });
  sendJson(res, 200, { ok: true, ...result });
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const route = createApiRoute(handler);
export { route as DELETE };
