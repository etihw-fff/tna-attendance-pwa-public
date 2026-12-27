import type {
  DbClient,
  DbExecutor,
  DbTransactionalClient,
} from '../src/server/db/types';
import { assertManagementSchemaReady } from '../src/server/db/managementSchema';
import {
  assertCompanyGenerationCurrent,
  assertValidCompanyGenerationId,
  readCompanyGenerationSnapshot,
} from '../src/server/companyGeneration';
import { readRequiredDbInteger } from '../src/server/db/rowValues';
import { runBestEffort } from '../src/server/bestEffort';

type CompanyGenerationContext = {
  companyId: string;
  companyGenerationId: string;
};

export const readCompanyUsage = async (db: DbExecutor, companyId: string) => {
  await assertManagementSchemaReady(db);
  const company = await db.execute({
    sql: 'SELECT id, name, generation_id FROM companies WHERE id = ? LIMIT 1',
    args: [companyId],
  });
  const row = company.rows[0];
  if (!row) return null;

  const countResult = await db.execute({
    sql: 'SELECT COUNT(*) AS count FROM users WHERE company_id = ? AND is_active = 1',
    args: [companyId],
  });
  const countRow = countResult.rows[0];
  if (!countRow)
    throw new Error(
      'Database row invariant violation: users.active_count row is required',
    );
  return {
    company: row,
    activeUserCount: readRequiredDbInteger(
      countRow.count,
      'users.active_count',
    ),
  };
};

export const readCompanyScriptGeneration = async (
  db: DbExecutor,
  companyId: string,
): Promise<string> => {
  await assertManagementSchemaReady(db);
  return (await readCompanyGenerationSnapshot(db, companyId))
    .companyGenerationId;
};

export const createGenerationBoundCompanyDb = (
  db: DbClient,
  { companyId, companyGenerationId }: CompanyGenerationContext,
): DbTransactionalClient => {
  const expectedCompanyGenerationId =
    assertValidCompanyGenerationId(companyGenerationId);
  const generationBoundDb: DbTransactionalClient = {
    execute: db.execute.bind(db),
    transaction: async (...args) => {
      const tx = await db.transaction(...args);
      let handedOff = false;
      try {
        await assertCompanyGenerationCurrent(tx, {
          companyId,
          expectedCompanyGenerationId,
        });
        handedOff = true;
        return tx;
      } finally {
        if (!handedOff) {
          await runBestEffort(
            'company_script_transaction_rollback_failed',
            () => tx.rollback(),
          );
          tx.close();
        }
      }
    },
  };
  return generationBoundDb;
};

export const assertCompanyScriptGenerationCurrent = (
  db: DbExecutor,
  { companyId, companyGenerationId }: CompanyGenerationContext,
) =>
  assertCompanyGenerationCurrent(db, {
    companyId,
    expectedCompanyGenerationId:
      assertValidCompanyGenerationId(companyGenerationId),
  });

export const calculateRemainingUserSlots = (
  userLimit: number | null,
  activeUserCount: number,
): number | null =>
  userLimit === null ? null : Math.max(0, userLimit - activeUserCount);
