import type { z } from 'zod';
import { getManagementDb } from '../db/management';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import { assertNoActiveCompanyWriteLeases } from '../companyWriteLease';
import { assertValidCompanyId } from '../companyInput';
import { sendJson } from '../http';
import type { ApiRequest, ApiResponse } from '../http';
import { assertActiveSessionActor, requireHostSession } from '../security/auth';
import type { AuthSessionSnapshot } from '../security/auth';
import type { DbClient, DbTransaction } from '../db/types';
import { parseBodyWithSchema } from '../validation/http';

type HostSettingsMap = Record<string, unknown>;

export const readHostSettingsPatchContext = async <
  Schema extends z.ZodType<{ companyId: string }>,
>(
  req: ApiRequest,
  schema: Schema,
) => {
  const body = parseBodyWithSchema(req, schema);
  const companyId = assertValidCompanyId(body.companyId);

  const db = getManagementDb();
  await assertManagementSchemaReady(db);
  const session = await requireHostSession(db, req, { companyId });

  return { body, companyId, db, session };
};

export const sendHostSettingsJson = (
  res: ApiResponse,
  { settings }: { settings: HostSettingsMap },
): void => {
  sendJson(res, 200, { ok: true, settings });
};

export const runHostSettingsCompanyUpdate = <T>(
  db: DbClient,
  companyId: string,
  session: AuthSessionSnapshot,
  callback: (tx: DbTransaction) => T | Promise<T>,
): Promise<T> =>
  runManagementCompanyWriteTransaction(db, companyId, async (tx) => {
    await assertActiveSessionActor(tx, session);
    await assertNoActiveCompanyWriteLeases(tx, companyId);
    return callback(tx);
  });
