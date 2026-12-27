import { runBestEffort } from '../bestEffort';
import { createId } from '../id';
import {
  shouldDropAdminSecurityPayload,
  shouldDropCompanyAdminAuditPayload,
} from '../admin/auditGuards';
import type { CompanyGeneration } from '../admin/auditGuards';
import {
  readNullableDbString,
  readRequiredDbEnum,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import type { DbClient, DbExecutor } from '../db/types';
import { SECURITY_EVENT_OUTCOMES } from '../../utils/securityEventContracts';
import type { SecurityEventOutcome } from '../../utils/securityEventContracts';
import { EVENT_OUTBOX_DESTINATIONS } from '../../utils/runtimeContracts';
import {
  deliverAdminAuditRecord,
  deliverAdminSecurityRecord,
} from '../admin/eventDelivery';

const MAX_ERROR_LENGTH = 500;

type TransactionCapableExecutor = DbExecutor & {
  transaction?: DbClient['transaction'];
};

type OutboxPayload = Record<string, unknown> & {
  id: string;
  companyId?: string | null;
  companyGenerationId?: string;
  actorType?: string | null;
  actorId?: string | null;
  action?: string;
  outcome?: unknown;
  detailsJson?: string | null;
  createdAt: number;
  sessionId?: string | null;
  targetType?: string;
  targetId?: string | null;
  beforeJson?: string | null;
  afterJson?: string | null;
};

type AdminSecurityDeliveryPayload = {
  sessionId: string | null;
  companyId: string | null;
  companyGenerationId: string | null;
  action: string;
  outcome: SecurityEventOutcome;
  detailsJson: string | null;
};

type AdminAuditDeliveryPayload = {
  sessionId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  companyGenerationId: string | null;
  beforeJson: string | null;
  afterJson: string | null;
};

export { EVENT_OUTBOX_DESTINATIONS };
export type EventOutboxDestination = (typeof EVENT_OUTBOX_DESTINATIONS)[number];
export type EventOutboxRetryResult = {
  selected: number;
  attempted: number;
  delivered: number;
  failed: number;
  pending: number;
  skippedByBudget: number;
  errors: Array<{ id: string; destination: string; error: string }>;
};

const safeError = (error: unknown): string =>
  String(error instanceof Error ? error.message : error).slice(
    0,
    MAX_ERROR_LENGTH,
  );

const readOutboxPayload = (payloadJson: string): OutboxPayload => {
  const parsed: unknown = JSON.parse(payloadJson);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Event outbox payload must be a JSON object');
  }
  const record = Object.fromEntries(Object.entries(parsed));
  const id = record.id;
  const createdAt = record.createdAt;
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('Event outbox payload id is required');
  }
  if (
    typeof createdAt !== 'number' ||
    !Number.isFinite(createdAt) ||
    !Number.isInteger(createdAt)
  ) {
    throw new Error('Event outbox payload createdAt must be an integer');
  }
  return { ...record, id, createdAt };
};

const readPayloadCompanyGenerationId = (payload: OutboxPayload): string =>
  String(payload.companyGenerationId || '').trim();

const readPayloadCompanyId = (payload: OutboxPayload): string => {
  const direct = String(payload.companyId || '').trim();
  if (direct) return direct;
  if (payload.targetType === 'company') {
    return String(payload.targetId || '').trim();
  }
  return '';
};

const readAdminSecurityDeliveryPayload = (
  payload: OutboxPayload,
): AdminSecurityDeliveryPayload => {
  const companyId = readNullableDbString(
    payload.companyId,
    'event_delivery_outbox.payload.companyId',
  );
  const companyGenerationId = readNullableDbString(
    payload.companyGenerationId,
    'event_delivery_outbox.payload.companyGenerationId',
  );

  return {
    sessionId: readNullableDbString(
      payload.sessionId,
      'event_delivery_outbox.payload.sessionId',
    ),
    companyId: companyId?.trim() || null,
    companyGenerationId: companyGenerationId?.trim() || null,
    action: readRequiredDbNonEmptyString(
      payload.action,
      'event_delivery_outbox.payload.action',
    ),
    outcome: readRequiredDbEnum(
      payload.outcome,
      'event_delivery_outbox.payload.outcome',
      SECURITY_EVENT_OUTCOMES,
    ),
    detailsJson: readNullableDbString(
      payload.detailsJson,
      'event_delivery_outbox.payload.detailsJson',
    ),
  };
};

const readAdminAuditDeliveryPayload = (
  payload: OutboxPayload,
): AdminAuditDeliveryPayload => {
  const companyGenerationId = readNullableDbString(
    payload.companyGenerationId,
    'event_delivery_outbox.payload.companyGenerationId',
  );

  return {
    sessionId: readNullableDbString(
      payload.sessionId,
      'event_delivery_outbox.payload.sessionId',
    ),
    action: readRequiredDbNonEmptyString(
      payload.action,
      'event_delivery_outbox.payload.action',
    ),
    targetType: readRequiredDbNonEmptyString(
      payload.targetType,
      'event_delivery_outbox.payload.targetType',
    ),
    targetId: readRequiredDbNonEmptyString(
      payload.targetId,
      'event_delivery_outbox.payload.targetId',
    ),
    companyGenerationId: companyGenerationId?.trim() || null,
    beforeJson: readNullableDbString(
      payload.beforeJson,
      'event_delivery_outbox.payload.beforeJson',
    ),
    afterJson: readNullableDbString(
      payload.afterJson,
      'event_delivery_outbox.payload.afterJson',
    ),
  };
};

const runManagementOutboxTransaction = async <T>(
  managementDb: TransactionCapableExecutor,
  callback: (db: DbExecutor) => T | Promise<T>,
): Promise<T> => {
  if (typeof managementDb.transaction !== 'function') {
    return callback(managementDb);
  }
  const tx = await managementDb.transaction('write');
  let completed = false;
  try {
    const result = await callback(tx);
    await tx.commit();
    completed = true;
    return result;
  } finally {
    if (!completed) {
      await runBestEffort('event_outbox_transaction_rollback_failed', () =>
        tx.rollback(),
      );
    }
    tx.close();
  }
};

const shouldDropQueuedPayload = async (
  managementDb: DbExecutor,
  destination: string,
  payload: OutboxPayload,
): Promise<boolean> => {
  if (destination === 'admin_security') {
    return shouldDropAdminSecurityPayload(managementDb, payload);
  }
  if (destination === 'admin_audit') {
    return shouldDropCompanyAdminAuditPayload(managementDb, payload);
  }
  return false;
};

export const enqueueEventDelivery = async (
  managementDb: TransactionCapableExecutor,
  {
    destination,
    payload,
    error = null,
  }: {
    destination: EventOutboxDestination;
    payload: OutboxPayload;
    error?: unknown;
  },
): Promise<string | null> => {
  const companyId = readPayloadCompanyId(payload);
  const companyGenerationId = readPayloadCompanyGenerationId(payload);
  const now = Date.now();
  const id = createId('event_outbox');
  return runManagementOutboxTransaction(managementDb, async (tx) => {
    if (await shouldDropQueuedPayload(tx, destination, payload)) {
      return null;
    }
    await tx.execute({
      sql: `INSERT INTO event_delivery_outbox
            (id, destination, company_id, company_generation_id, payload_json, attempt_count, last_error, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      args: [
        id,
        destination,
        companyId || null,
        companyGenerationId || null,
        JSON.stringify(payload),
        error ? safeError(error) : null,
        now,
        now,
      ],
    });
    return id;
  });
};

const deliverAdminSecurity = async (
  managementDb: TransactionCapableExecutor,
  adminDb: DbExecutor,
  payload: OutboxPayload,
) =>
  runManagementOutboxTransaction(managementDb, async (tx) => {
    if (await shouldDropAdminSecurityPayload(tx, payload)) {
      await adminDb.execute({
        sql: 'DELETE FROM security_events WHERE id = ?',
        args: [payload.id],
      });
      return { dropped: true };
    }

    const securityPayload = readAdminSecurityDeliveryPayload(payload);
    return deliverAdminSecurityRecord(adminDb, {
      id: payload.id,
      ...securityPayload,
      createdAt: payload.createdAt,
    });
  });

const deliverAdminAudit = async (
  managementDb: TransactionCapableExecutor,
  adminDb: DbExecutor,
  payload: OutboxPayload,
) =>
  runManagementOutboxTransaction(managementDb, async (tx) => {
    if (await shouldDropCompanyAdminAuditPayload(tx, payload)) {
      await adminDb.execute({
        sql: 'DELETE FROM admin_audit_logs WHERE id = ?',
        args: [payload.id],
      });
      return { dropped: true };
    }
    const auditPayload = readAdminAuditDeliveryPayload(payload);
    return deliverAdminAuditRecord(adminDb, {
      id: payload.id,
      ...auditPayload,
      createdAt: payload.createdAt,
    });
  });

export const retryEventDeliveryOutbox = async (
  managementDb: TransactionCapableExecutor,
  adminDb: DbExecutor,
  {
    limit = 25,
    deadline = 0,
    minRemainingMs = 1_500,
  }: { limit?: unknown; deadline?: number; minRemainingMs?: number } = {},
): Promise<EventOutboxRetryResult> => {
  const normalizedLimit = Math.max(1, Math.min(100, Number(limit) || 25));
  const result = await managementDb.execute({
    sql: `SELECT id, destination, payload_json
          FROM event_delivery_outbox
          ORDER BY updated_at ASC, created_at ASC
          LIMIT ?`,
    args: [normalizedLimit],
  });
  let attempted = 0;
  let delivered = 0;
  let failed = 0;
  let skippedByBudget = 0;
  const errors: Array<{ id: string; destination: string; error: string }> = [];
  for (let index = 0; index < result.rows.length; index += 1) {
    if (deadline && Date.now() + minRemainingMs > deadline) {
      skippedByBudget = result.rows.length - index;
      break;
    }
    const row = result.rows[index];
    const rowId = readRequiredDbNonEmptyString(
      row.id,
      'event_delivery_outbox.id',
    );
    const destination = readRequiredDbEnum(
      row.destination,
      'event_delivery_outbox.destination',
      EVENT_OUTBOX_DESTINATIONS,
    );
    const payloadJson = readRequiredDbNonEmptyString(
      row.payload_json,
      'event_delivery_outbox.payload_json',
    );
    attempted += 1;
    try {
      const payload = readOutboxPayload(payloadJson);
      if (destination === 'admin_security') {
        await deliverAdminSecurity(managementDb, adminDb, payload);
      } else {
        await deliverAdminAudit(managementDb, adminDb, payload);
      }
      await managementDb.execute({
        sql: 'DELETE FROM event_delivery_outbox WHERE id = ?',
        args: [rowId],
      });
      delivered += 1;
    } catch (error) {
      failed += 1;
      const message = safeError(error);
      errors.push({
        id: rowId,
        destination,
        error: message,
      });
      await managementDb
        .execute({
          sql: `UPDATE event_delivery_outbox
              SET attempt_count = attempt_count + 1, last_error = ?, updated_at = ?
              WHERE id = ?`,
          args: [message, Date.now(), rowId],
        })
        .catch((updateError: unknown) => {
          console.error(
            JSON.stringify({
              event: 'event_outbox_checkpoint_failed',
              id: rowId,
              error: safeError(updateError),
            }),
          );
        });
    }
  }
  const pendingResult = await managementDb.execute({
    sql: 'SELECT COUNT(*) AS count FROM event_delivery_outbox',
    args: [],
  });
  const pendingRow = pendingResult.rows[0];
  if (!pendingRow)
    throw new Error(
      'Database row invariant violation: event_delivery_outbox count row is required',
    );
  return {
    selected: result.rows.length,
    attempted,
    delivered,
    failed,
    pending: readRequiredDbInteger(
      pendingRow.count,
      'event_delivery_outbox.count',
    ),
    skippedByBudget,
    errors,
  };
};

export const deleteEventOutboxRowsForCompanyGenerations = async (
  db: DbExecutor,
  generations: readonly CompanyGeneration[] = [],
): Promise<number> => {
  const generationIds = [
    ...new Set(
      generations
        .map((generation) => generation.ownerGenerationId.trim())
        .filter(Boolean),
    ),
  ];
  if (!generationIds.length) return 0;
  const placeholders = generationIds.map(() => '?').join(', ');
  const result = await db.execute({
    sql: `DELETE FROM event_delivery_outbox
          WHERE company_generation_id IN (${placeholders})`,
    args: generationIds,
  });
  return result.rowsAffected;
};
