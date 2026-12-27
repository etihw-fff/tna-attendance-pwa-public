import type { DbExecutor } from '../db/types';
import {
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import { clearCompanyDbCache } from '../db/company';
import { isUnknownRecord } from '../../utils/unknownRecord';
import { enqueueEventDelivery } from '../security/eventOutbox';
import { createAdminAuditPayload } from './audit';
import type { AdminAuditEntry } from './audit';
import { writeSecurityEvent } from '../security/securityEvents';
import type { SecurityEventEntry } from '../security/securityEvents';

type SqlValue = string | number | bigint | boolean | null;
type SqlStatement = { sql: string; args: SqlValue[] };
export type AdminEventContext = { sessionId: string };
type AdminCompanySecurityEvent = Omit<
  SecurityEventEntry,
  'actorType' | 'actorId'
>;
type MutationEventOptions = {
  audit?: AdminAuditEntry | null;
  securityEvents?: AdminCompanySecurityEvent[];
};
export type OperationContext = {
  companyGenerationId: string;
  setCompanyGenerationId: (generationId: string) => void;
  createAppliedCheckpointStatement: (input: {
    companyId: string;
    now: number;
  }) => SqlStatement;
  createSecurityEventStatement: (input: {
    companyId: string;
    now: number;
  }) => SqlStatement;
};
export const clearCompanyRuntimeCaches = (companyId: string): void => {
  clearCompanyDbCache(companyId);
};

export const recordAdminCompanyMutationEvents = async (
  tx: DbExecutor,
  adminEventContext: AdminEventContext | null | undefined,
  { audit = null, securityEvents = [] }: MutationEventOptions = {},
): Promise<void> => {
  if (!adminEventContext) return;
  const sessionId = adminEventContext.sessionId.trim();
  if (!sessionId) throw new Error('Admin event context sessionId is required');
  let auditCompanyGeneration: {
    generationId: string;
    createdAt: number;
  } | null = null;
  if (audit) {
    let auditPayload: AdminAuditEntry = audit;
    if (audit.targetType === 'company') {
      const generationRow = (
        await tx.execute({
          sql: 'SELECT generation_id, created_at FROM companies WHERE id = ? LIMIT 1',
          args: [audit.targetId],
        })
      ).rows[0];
      auditCompanyGeneration = generationRow
        ? {
            generationId: readRequiredDbNonEmptyString(
              generationRow.generation_id,
              'companies.generation_id',
            ),
            createdAt: readRequiredDbInteger(
              generationRow.created_at,
              'companies.created_at',
            ),
          }
        : null;
      const withGeneration = (snapshot: unknown): unknown => {
        if (!isUnknownRecord(snapshot)) return snapshot;
        const row = snapshot;
        const snapshotGenerationId =
          typeof row.generationId === 'string' && row.generationId.trim()
            ? row.generationId
            : null;
        const snapshotCreatedAt =
          typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
            ? row.createdAt
            : null;
        return {
          ...row,
          generationId:
            snapshotGenerationId ??
            auditCompanyGeneration?.generationId ??
            null,
          createdAt:
            snapshotCreatedAt ?? auditCompanyGeneration?.createdAt ?? null,
        };
      };
      auditPayload = {
        ...audit,
        before: withGeneration(audit.before),
        after: withGeneration(audit.after),
      };
    }
    await enqueueEventDelivery(tx, {
      destination: 'admin_audit',
      payload: createAdminAuditPayload({
        sessionId,
        ...auditPayload,
      }),
    });
  }
  for (const event of securityEvents) {
    const companyGenerationId =
      event.companyId &&
      event.companyId === (audit?.targetId || '') &&
      auditCompanyGeneration
        ? auditCompanyGeneration.generationId
        : event.companyGenerationId;
    await writeSecurityEvent(tx, {
      ...event,
      actorType: 'admin',
      actorId: sessionId,
      outcome: event.outcome ?? 'success',
      companyGenerationId,
    });
  }
};
