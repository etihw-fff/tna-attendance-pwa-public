import { runBestEffort } from './bestEffort';
import {
  assertCompanyGenerationCurrent,
  readCompanyDeleteState,
} from './companyGeneration';
import { assertManagementSchemaReady } from './db/managementSchema';
import type {
  DbExecutor,
  DbTransaction,
  DbTransactionalClient,
} from './db/types';
import { ApiError } from './http';

type CompanyWriteOptions = {
  expectedCompanyGenerationId?: string;
  allowDeleteLifecycle?: boolean;
};

const assertCompanyWriteAllowedAfterSchemaReady = async (
  db: DbExecutor,
  companyId: string,
  { allowDeleteLifecycle = false }: { allowDeleteLifecycle?: boolean } = {},
): Promise<void> => {
  if (allowDeleteLifecycle) return;
  const result = await db.execute({
    sql: 'SELECT delete_state FROM companies WHERE id = ? LIMIT 1',
    args: [companyId],
  });
  const row = result.rows[0];
  if (!row) return;
  const deleteState = readCompanyDeleteState(row.delete_state);
  if (deleteState !== null) {
    throw new ApiError(
      423,
      '会社削除処理が未完了です。削除を再実行するか、完了後に操作してください',
      'company_delete_in_progress',
    );
  }
};

export const assertCompanyWriteAllowed = async (
  db: DbExecutor,
  companyId: string,
  options: { allowDeleteLifecycle?: boolean } = {},
): Promise<void> => {
  await assertManagementSchemaReady(db);
  await assertCompanyWriteAllowedAfterSchemaReady(db, companyId, options);
};

export const runManagementCompanyWriteTransaction = async <T>(
  db: DbTransactionalClient,
  companyId: string,
  callback: (tx: DbTransaction) => T | Promise<T>,
  options: CompanyWriteOptions = {},
): Promise<T> => {
  await assertManagementSchemaReady(db);
  const tx = await db.transaction('write');
  let committed = false;
  try {
    if (options.expectedCompanyGenerationId) {
      await assertCompanyGenerationCurrent(tx, {
        companyId,
        expectedCompanyGenerationId: options.expectedCompanyGenerationId,
        allowDeleteLifecycle: Boolean(options.allowDeleteLifecycle),
      });
    } else {
      await assertCompanyWriteAllowedAfterSchemaReady(tx, companyId, options);
    }
    const result = await callback(tx);
    await tx.commit();
    committed = true;
    return result;
  } finally {
    if (!committed) {
      await runBestEffort('transaction_rollback_failed', () => tx.rollback(), {
        source: 'src/server/companyWriteTransaction.ts',
      });
    }
    tx.close();
  }
};
