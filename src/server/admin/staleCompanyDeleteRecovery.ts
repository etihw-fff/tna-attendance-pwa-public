import { assertManagementSchemaReady } from '../db/managementSchema';
import { readRequiredDbNonEmptyString } from '../db/rowValues';
import type { DbClient, DbExecutor } from '../db/types';
import { isSupersededCompanyGenerationErrorCode } from '../companyGeneration';
import { toUnknownRecord } from '../../utils/unknownRecord';
import { deleteCompanyFromAdmin } from './companyDeletion';

const COMPANY_DELETE_ERROR_MAX_LENGTH = 500;

type DeleteCompany = typeof deleteCompanyFromAdmin;
type DeleteCompanyOptions = NonNullable<Parameters<DeleteCompany>[3]>;
export type StaleCompanyDeleteRecoveryResult = {
  selected: number;
  recovered: number;
  superseded: number;
  failed: number;
  skippedByBudget: number;
  errors: Array<{ companyId: string; error: string }>;
};
type RecoveryOptions = {
  adminDb?: DbExecutor | null;
  limit?: number;
  deleteCompanyDatabaseWithCleanup?: DeleteCompanyOptions['deleteCompanyDatabaseWithCleanup'];
  deleteCompany?: DeleteCompany;
  ensureSchema?: typeof assertManagementSchemaReady;
  now?: number;
  deadline?: number;
  minRemainingMs?: number;
};

const serializeCompanyDeleteError = (error: unknown): string =>
  String(error instanceof Error ? error.message : error).slice(
    0,
    COMPANY_DELETE_ERROR_MAX_LENGTH,
  );

const errorCode = (error: unknown): string =>
  String(toUnknownRecord(error).code || '');

const isSupersededDeleteTargetError = (error: unknown): boolean =>
  isSupersededCompanyGenerationErrorCode(errorCode(error));

export const recoverStaleCompanyDeletesGenerationBound = async (
  db: DbClient,
  {
    adminDb = null,
    limit = 5,
    deleteCompanyDatabaseWithCleanup,
    deleteCompany = deleteCompanyFromAdmin,
    ensureSchema = assertManagementSchemaReady,
    now = Date.now(),
    deadline = 0,
    minRemainingMs = 0,
  }: RecoveryOptions = {},
): Promise<StaleCompanyDeleteRecoveryResult> => {
  await ensureSchema(db);
  const normalizedLimit = Math.max(1, Math.min(50, limit));
  const rows = (
    await db.execute({
      sql: `SELECT id, generation_id, created_at, delete_claim_expires_at
          FROM companies
          WHERE delete_state = 'deleting'
            AND delete_claim_expires_at <= ?
          ORDER BY delete_claim_expires_at ASC, created_at ASC
          LIMIT ?`,
      args: [now, normalizedLimit],
    })
  ).rows;
  let recovered = 0;
  let superseded = 0;
  let failed = 0;
  let processed = 0;
  let skippedByBudget = 0;
  const errors: StaleCompanyDeleteRecoveryResult['errors'] = [];

  for (const row of rows) {
    if (deadline > 0 && Date.now() + Math.max(0, minRemainingMs) > deadline) {
      skippedByBudget = rows.length - processed;
      break;
    }
    processed += 1;
    const targetCompanyId = readRequiredDbNonEmptyString(
      row.id,
      'companies.id',
    );
    const expectedCompanyGenerationId = readRequiredDbNonEmptyString(
      row.generation_id,
      'companies.generation_id',
    );
    try {
      await deleteCompany(
        db,
        targetCompanyId,
        {
          confirmCompanyId: targetCompanyId,
        },
        {
          adminDb,
          ...(deleteCompanyDatabaseWithCleanup
            ? { deleteCompanyDatabaseWithCleanup }
            : {}),
          expectedCompanyGenerationId,
          now: Date.now(),
          deadline,
          minRemainingMs,
        },
      );
      recovered += 1;
    } catch (error) {
      if (isSupersededDeleteTargetError(error)) {
        superseded += 1;
        continue;
      }
      if (errorCode(error) === 'maintenance_budget_exhausted') {
        skippedByBudget = rows.length - processed + 1;
        break;
      }
      failed += 1;
      errors.push({
        companyId: targetCompanyId,
        error: serializeCompanyDeleteError(error),
      });
    }
  }

  return {
    selected: rows.length,
    recovered,
    superseded,
    failed,
    skippedByBudget,
    errors,
  };
};
