import { readRequiredDbNonEmptyString } from '../db/rowValues';
import type { DbExecutor } from '../db/types';
import { readCompanyDeleteState } from '../companyGeneration';

export type CompanyGeneration = {
  ownerGenerationId: string;
};

type CompanyAdminAuditPayload = {
  targetType?: unknown;
  companyGenerationId?: unknown;
};

type AdminSecurityGuardPayload = {
  companyGenerationId?: unknown;
};

const readPayloadGenerationId = (value: unknown): string => {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new Error('Admin event companyGenerationId must be a string');
  }
  return value.trim();
};

const readPreviousGenerationId = async (
  managementDb: DbExecutor,
  replacementGenerationId: string,
): Promise<string | null> => {
  const row = (
    await managementDb.execute({
      sql: `SELECT generation_id
            FROM company_generation_history
            WHERE replacement_generation_id = ?
            LIMIT 1`,
      args: [replacementGenerationId],
    })
  ).rows[0];
  if (!row) return null;

  return readRequiredDbNonEmptyString(
    row.generation_id,
    'company_generation_history.generation_id',
  );
};

const readReplacementGenerationId = async (
  managementDb: DbExecutor,
  generationId: string,
): Promise<string | null> => {
  const row = (
    await managementDb.execute({
      sql: `SELECT replacement_generation_id
            FROM company_generation_history
            WHERE generation_id = ?
            LIMIT 1`,
      args: [generationId],
    })
  ).rows[0];
  if (!row) return null;
  return readRequiredDbNonEmptyString(
    row.replacement_generation_id,
    'company_generation_history.replacement_generation_id',
  );
};

export const readDeletedCompanyGenerations = async (
  managementDb: DbExecutor,
  { ownerGenerationId }: { ownerGenerationId: string },
): Promise<CompanyGeneration[]> => {
  const currentGenerationId = ownerGenerationId.trim();
  if (!currentGenerationId) return [];

  const generations: CompanyGeneration[] = [
    {
      ownerGenerationId: currentGenerationId,
    },
  ];

  const visited = new Set<string>([currentGenerationId]);
  let replacementGenerationId = currentGenerationId;
  while (replacementGenerationId) {
    const previousGenerationId = await readPreviousGenerationId(
      managementDb,
      replacementGenerationId,
    );
    if (!previousGenerationId || visited.has(previousGenerationId)) break;
    visited.add(previousGenerationId);
    generations.push({
      ownerGenerationId: previousGenerationId,
    });
    replacementGenerationId = previousGenerationId;
  }

  return generations;
};

const shouldDropCompanyGeneration = async (
  managementDb: DbExecutor,
  generationId: string,
): Promise<boolean> => {
  let currentGenerationId = generationId;
  const visited = new Set<string>();
  while (!visited.has(currentGenerationId)) {
    visited.add(currentGenerationId);

    const company = (
      await managementDb.execute({
        sql: 'SELECT delete_state FROM companies WHERE generation_id = ? LIMIT 1',
        args: [currentGenerationId],
      })
    ).rows[0];
    if (company) return readCompanyDeleteState(company.delete_state) !== null;

    const replacementGenerationId = await readReplacementGenerationId(
      managementDb,
      currentGenerationId,
    );
    if (!replacementGenerationId) return true;
    currentGenerationId = replacementGenerationId;
  }

  return false;
};

export const shouldDropCompanyAdminAuditPayload = async (
  managementDb: DbExecutor,
  payload: CompanyAdminAuditPayload,
): Promise<boolean> => {
  if (payload.targetType !== 'company') return false;
  const generationId = readPayloadGenerationId(payload.companyGenerationId);
  if (!generationId) return false;
  return shouldDropCompanyGeneration(managementDb, generationId);
};

export const shouldDropAdminSecurityPayload = async (
  managementDb: DbExecutor,
  payload: AdminSecurityGuardPayload,
): Promise<boolean> => {
  const generationId = readPayloadGenerationId(payload.companyGenerationId);
  if (!generationId) return false;
  return shouldDropCompanyGeneration(managementDb, generationId);
};

const uniqueGenerationIds = (
  generations: readonly CompanyGeneration[],
): string[] => [
  ...new Set(
    generations
      .map((generation) => generation.ownerGenerationId.trim())
      .filter(Boolean),
  ),
];

export const deleteAdminAuditLogsForCompanyGenerations = async (
  adminDb: DbExecutor,
  generations: readonly CompanyGeneration[],
): Promise<number> => {
  const generationIds = uniqueGenerationIds(generations);
  if (!generationIds.length) return 0;
  const placeholders = generationIds.map(() => '?').join(', ');
  const result = await adminDb.execute({
    sql: `DELETE FROM admin_audit_logs
          WHERE company_generation_id IN (${placeholders})`,
    args: generationIds,
  });
  return result.rowsAffected;
};

export const deleteAdminSecurityEventsForCompanyGenerations = async (
  adminDb: DbExecutor,
  generations: readonly CompanyGeneration[],
): Promise<number> => {
  const generationIds = uniqueGenerationIds(generations);
  if (!generationIds.length) return 0;
  const placeholders = generationIds.map(() => '?').join(', ');
  const result = await adminDb.execute({
    sql: `DELETE FROM security_events
          WHERE company_generation_id IN (${placeholders})`,
    args: generationIds,
  });
  return result.rowsAffected;
};
