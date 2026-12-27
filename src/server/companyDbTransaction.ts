import { runBestEffort } from './bestEffort';
import { assertCompanyGenerationCurrent } from './companyGeneration';
import type { DbClient, DbExecutor, DbTransaction } from './db/types';
import { ApiError } from './http';

export const runCompanyDbWriteTransaction = async <T>(
  companyDb: DbClient,
  companyId: string,
  callback: (tx: DbTransaction) => T | Promise<T>,
  {
    managementDb = null,
    expectedCompanyGenerationId = '',
  }: {
    managementDb?: DbExecutor | null;
    expectedCompanyGenerationId?: string;
  } = {},
): Promise<T> => {
  if (expectedCompanyGenerationId) {
    if (!managementDb) {
      throw new ApiError(
        500,
        '会社世代確認に必要なManagement DBを確認できません',
        'company_generation_guard_missing',
      );
    }
    await assertCompanyGenerationCurrent(managementDb, {
      companyId,
      expectedCompanyGenerationId,
    });
  }

  const tx = await companyDb.transaction('write');
  let committed = false;
  try {
    const result = await callback(tx);
    await tx.commit();
    committed = true;
    return result;
  } finally {
    if (!committed) {
      await runBestEffort('company_db_transaction_rollback_failed', () =>
        tx.rollback(),
      );
    }
    tx.close();
  }
};
