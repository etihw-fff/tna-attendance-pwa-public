import { runCompanyDbWriteTransaction } from './companyDbTransaction';
import { withCompanyWriteLease } from './companyWriteLease';
import { getEnsuredCompanyDb } from './db/company';
import {
  readNullableDbString,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import type { DbClient, DbExecutor } from './db/types';
import { toUnknownRecord } from '../utils/unknownRecord';

type SqlArg = string | number | bigint | boolean | null | Uint8Array;
type GenerationSnapshotRow = Record<string, unknown>;
type CleanupResult = {
  companyId: string;
  deleted: number;
  ok: boolean;
  stale?: boolean;
  source: 'scan';
  error?: string;
};

type CleanupOptions = {
  retentionBefore: number;
  now: number;
  limit?: number;
  deadline: number;
  getCompanyDb?: typeof getEnsuredCompanyDb;
};

type CompanyExportLogCleanupResult = {
  results: CleanupResult[];
  skippedByBudget: number;
  wrapped: boolean;
};

const deleteRows = async (
  db: DbExecutor,
  sql: string,
  args: SqlArg[] = [],
): Promise<number> => {
  const result = await db.execute({ sql, args });
  return result.rowsAffected;
};

const isStaleCompanyExportCleanupTargetError = (error: unknown): boolean => {
  const record = toUnknownRecord(error);
  return [
    'company_generation_mismatch',
    'company_delete_in_progress',
    'company_database_not_configured',
    'company_not_found',
  ].includes(String(record.code || record.message || ''));
};

const readCompanyIdsAfterCursor = async (
  managementDb: DbExecutor,
  { cursor = '', limit = 0 }: { cursor?: string; limit?: number } = {},
): Promise<{ rows: GenerationSnapshotRow[]; wrapped: boolean }> => {
  if (limit <= 0) return { rows: [], wrapped: false };

  let rows: GenerationSnapshotRow[] = (
    await managementDb.execute({
      sql: `SELECT cd.company_id, c.generation_id AS company_generation_id
            FROM company_databases cd
            INNER JOIN companies c ON c.id = cd.company_id
            WHERE cd.company_id > ?
            ORDER BY cd.company_id ASC
            LIMIT ?`,
      args: [cursor, limit],
    })
  ).rows;

  let wrapped = false;
  if (!rows.length && cursor) {
    wrapped = true;
    rows = (
      await managementDb.execute({
        sql: `SELECT cd.company_id, c.generation_id AS company_generation_id
              FROM company_databases cd
              INNER JOIN companies c ON c.id = cd.company_id
              ORDER BY cd.company_id ASC
              LIMIT ?`,
        args: [limit],
      })
    ).rows;
  }

  return { rows, wrapped };
};

const writeCursor = async (
  managementDb: DbExecutor,
  companyId: string,
  now: number,
): Promise<void> => {
  if (!companyId) return;
  await managementDb.execute({
    sql: `INSERT INTO maintenance_state(key,value,updated_at)
          VALUES('export_log_cleanup_cursor',?,?)
          ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,
    args: [companyId, now],
  });
};

export const cleanupCompanyExportLogsForMaintenance = async (
  managementDb: DbClient,
  {
    retentionBefore,
    now,
    limit = 5,
    deadline,
    getCompanyDb = getEnsuredCompanyDb,
  }: CleanupOptions,
): Promise<CompanyExportLogCleanupResult> => {
  const normalizedLimit = Math.max(1, Math.min(50, limit));
  const cursorRow = (
    await managementDb.execute({
      sql: "SELECT value FROM maintenance_state WHERE key = 'export_log_cleanup_cursor' LIMIT 1",
      args: [],
    })
  ).rows[0];
  const cursor = cursorRow
    ? (readNullableDbString(cursorRow.value, 'maintenance_state.value') ?? '')
    : '';
  const selection = await readCompanyIdsAfterCursor(managementDb, {
    cursor,
    limit: normalizedLimit,
  });

  const results: CleanupResult[] = [];
  let processedRows = 0;
  let lastProcessedCompanyId = cursor;

  for (const row of selection.rows) {
    if (Date.now() + 500 > deadline) break;

    const companyId = readRequiredDbNonEmptyString(
      row.company_id,
      'company_databases.company_id',
    );
    const expectedCompanyGenerationId = readRequiredDbNonEmptyString(
      row.company_generation_id,
      'companies.generation_id',
    );

    processedRows += 1;
    lastProcessedCompanyId = companyId;

    try {
      const deleted = await withCompanyWriteLease(
        managementDb,
        {
          companyId,
          purpose: 'export-log-cleanup',
          expectedCompanyGenerationId,
          allowInactive: true,
        },
        async () => {
          const companyDb = await getCompanyDb(companyId, {
            expectedCompanyGenerationId,
          });
          return runCompanyDbWriteTransaction(
            companyDb,
            companyId,
            (tx) =>
              deleteRows(tx, 'DELETE FROM export_logs WHERE created_at < ?', [
                retentionBefore,
              ]),
            { managementDb, expectedCompanyGenerationId },
          );
        },
        {
          releaseFailureEvent: 'export_log_cleanup_write_lease_release_failed',
          releaseFailureDetails: { companyId },
        },
      );
      results.push({
        companyId,
        deleted,
        ok: true,
        source: 'scan',
      });
    } catch (error) {
      if (isStaleCompanyExportCleanupTargetError(error)) {
        results.push({
          companyId,
          deleted: 0,
          ok: true,
          stale: true,
          source: 'scan',
        });
        continue;
      }
      results.push({
        companyId,
        deleted: 0,
        ok: false,
        source: 'scan',
        error: String(error instanceof Error ? error.message : error).slice(
          0,
          300,
        ),
      });
    }
  }

  if (lastProcessedCompanyId !== cursor) {
    await writeCursor(managementDb, lastProcessedCompanyId, now);
  }

  return {
    results,
    skippedByBudget: Math.max(0, selection.rows.length - processedRows),
    wrapped: selection.wrapped,
  };
};
