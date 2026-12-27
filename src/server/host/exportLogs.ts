import { assertCompanyUserExists } from '../companyUsers';
import type { DbClient, DbExecutor } from '../db/types';
import type { AuthSessionSnapshot } from '../security/auth';
import { createId } from '../id';
import { getEnsuredCompanyDb } from '../db/company';
import { runCompanyDbWriteTransaction } from '../companyDbTransaction';
import { withCompanyWriteLease } from '../companyWriteLease';
import type { ExportLogType } from '../../utils/runtimeContracts';

const assertExportTargetUserExists = async (
  db: DbExecutor,
  { targetUserId, companyId }: { targetUserId: string; companyId: string },
): Promise<void> =>
  assertCompanyUserExists(db, { companyId, userId: targetUserId });

const writeExportLog = (
  db: DbExecutor,
  {
    id,
    period,
    exportType,
    actorId,
    targetUserId,
    createdAt,
  }: {
    id: string;
    period: string;
    exportType: ExportLogType;
    actorId: string;
    targetUserId: string | null;
    createdAt: number;
  },
) =>
  db.execute({
    sql: `INSERT INTO export_logs
          (id, month, export_type, actor_id, target_user_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [id, period, exportType, actorId, targetUserId, createdAt],
  });

export const createHostExportLog = async (
  managementDb: DbClient,
  {
    companyId,
    period,
    exportType,
    targetUserId,
    session,
  }: {
    companyId: string;
    period: string;
    exportType: ExportLogType;
    targetUserId: string | null;
    session: AuthSessionSnapshot;
  },
) => {
  if (targetUserId) {
    await assertExportTargetUserExists(managementDb, {
      targetUserId,
      companyId,
    });
  }
  const expectedCompanyGenerationId = session.company_generation_id;
  return withCompanyWriteLease(
    managementDb,
    {
      companyId,
      actorType: 'host',
      actorId: session.actor_id,
      sessionId: session.id,
      purpose: 'export-log',
    },
    async () => {
      const companyDb = await getEnsuredCompanyDb(companyId, {
        expectedCompanyGenerationId,
      });
      const createdAt = Date.now();
      const id = createId('export');
      await runCompanyDbWriteTransaction(
        companyDb,
        companyId,
        (tx) =>
          writeExportLog(tx, {
            id,
            period,
            exportType,
            actorId: session.actor_id,
            targetUserId,
            createdAt,
          }),
        { managementDb, expectedCompanyGenerationId },
      );
      return { id, companyId, period, exportType, targetUserId, createdAt };
    },
    { releaseFailureEvent: 'export_log_write_lease_release_failed' },
  );
};
