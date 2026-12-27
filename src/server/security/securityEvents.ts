import { createId } from '../id';
import { getManagementDb } from '../db/management';
import { enqueueEventDelivery } from './eventOutbox';
import type { DbClient, DbExecutor } from '../db/types';
import type { SecurityEventOutcome } from '../../utils/securityEventContracts';
import { deliverAdminSecurityRecord } from '../admin/eventDelivery';

export type SecurityEventEntry = {
  companyId?: string | null;
  companyGenerationId?: string;
  actorType?: string | null;
  actorId?: string | null;
  action: string;
  outcome?: SecurityEventOutcome;
  details?: unknown;
  createdAt?: number;
};

type SecurityPayload = {
  id: string;
  companyId: string | null;
  companyGenerationId: string;
  actorType: string | null;
  actorId: string | null;
  action: string;
  outcome: SecurityEventOutcome;
  detailsJson: string | null;
  createdAt: number;
};

export type AdminSecurityEventEntry = {
  sessionId?: string | null;
  companyId?: string | null;
  companyGenerationId?: string;
  action: string;
  outcome?: SecurityEventOutcome;
  details?: unknown;
  createdAt?: number;
};

type AdminSecurityPayload = {
  id: string;
  sessionId: string | null;
  companyId: string | null;
  companyGenerationId: string;
  action: string;
  outcome: SecurityEventOutcome;
  detailsJson: string | null;
  createdAt: number;
};

type DeliveryResult = { rowsAffected: number; dropped?: boolean };
export type BestEffortDeliveryResult = {
  stored: boolean;
  queued: boolean;
  dropped?: boolean;
  error?: string;
};

const assertRequiredSecurityEventStored = (result: DeliveryResult): void => {
  if (result.dropped || result.rowsAffected !== 1) {
    throw new Error('Required security event was not stored');
  }
};

const serializeError = (error: unknown): string =>
  String(error instanceof Error ? error.message : error).slice(0, 500);

const serializeDetails = (value: unknown): string | null => {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value) ?? null;
};

const createSecurityPayload = ({
  companyId = null,
  companyGenerationId = '',
  actorType = null,
  actorId = null,
  action,
  outcome = 'info',
  details = null,
  createdAt = Date.now(),
}: SecurityEventEntry): SecurityPayload => {
  if (!action) throw new Error('Security event action is required');
  return {
    id: createId('sec'),
    companyId,
    companyGenerationId: companyGenerationId.trim(),
    actorType,
    actorId,
    action,
    outcome,
    detailsJson: serializeDetails(details),
    createdAt,
  };
};

const createAdminSecurityPayload = ({
  sessionId = null,
  companyId = null,
  companyGenerationId = '',
  action,
  outcome = 'info',
  details = null,
  createdAt = Date.now(),
}: AdminSecurityEventEntry): AdminSecurityPayload => {
  if (!action) throw new Error('Security event action is required');
  const normalizedCompanyId = companyId?.trim() || '';
  return {
    id: createId('admin_sec'),
    sessionId,
    companyId: normalizedCompanyId || null,
    companyGenerationId: companyGenerationId.trim(),
    action,
    outcome,
    detailsJson: serializeDetails(details),
    createdAt,
  };
};

const deliverSecurityEvent = async (
  db: DbExecutor,
  payload: SecurityPayload,
): Promise<DeliveryResult> => {
  if (!payload.companyId) {
    return db.execute({
      sql: `INSERT OR IGNORE INTO security_events
            (id, company_id, company_generation_id, actor_type, actor_id, action, outcome, details_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        payload.id,
        null,
        null,
        payload.actorType || null,
        payload.actorId || null,
        payload.action,
        payload.outcome,
        payload.detailsJson ?? null,
        payload.createdAt,
      ],
    });
  }
  if (!payload.companyGenerationId) return { rowsAffected: 0, dropped: true };
  return db.execute({
    sql: `INSERT OR IGNORE INTO security_events
          (id, company_id, company_generation_id, actor_type, actor_id, action, outcome, details_json, created_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM companies
            WHERE generation_id = ?
              AND delete_state IS NULL
          )`,
    args: [
      payload.id,
      payload.companyId,
      payload.companyGenerationId,
      payload.actorType || null,
      payload.actorId || null,
      payload.action,
      payload.outcome,
      payload.detailsJson ?? null,
      payload.createdAt,
      payload.companyGenerationId,
    ],
  });
};

const deliverAdminSecurityEvent = (
  db: DbExecutor,
  payload: AdminSecurityPayload,
) =>
  deliverAdminSecurityRecord(db, {
    id: payload.id,
    sessionId: payload.sessionId,
    companyId: payload.companyId,
    companyGenerationId: payload.companyGenerationId || null,
    action: payload.action,
    outcome: payload.outcome,
    detailsJson: payload.detailsJson,
    createdAt: payload.createdAt,
  });

export const writeSecurityEvent = async (
  db: DbExecutor,
  entry: SecurityEventEntry,
): Promise<void> => {
  const result = await deliverSecurityEvent(db, createSecurityPayload(entry));
  assertRequiredSecurityEventStored(result);
};

export const writeSecurityEventBestEffort = async (
  db: DbExecutor,
  entry: SecurityEventEntry,
): Promise<BestEffortDeliveryResult> => {
  try {
    const payload = createSecurityPayload(entry);
    const result = await deliverSecurityEvent(db, payload);
    return {
      stored: !result.dropped && result.rowsAffected !== 0,
      queued: false,
      dropped: Boolean(result.dropped) || result.rowsAffected === 0,
    };
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'security_event_delivery_failed',
        action: entry.action,
        error: serializeError(error),
      }),
    );
    return {
      stored: false,
      queued: false,
      error: serializeError(error),
    };
  }
};

export const writeAdminSecurityEvent = async (
  db: DbExecutor,
  entry: AdminSecurityEventEntry,
): Promise<void> => {
  const result = await deliverAdminSecurityEvent(
    db,
    createAdminSecurityPayload(entry),
  );
  assertRequiredSecurityEventStored(result);
};

export const writeAdminSecurityEventBestEffort = async (
  db: DbClient,
  entry: AdminSecurityEventEntry,
  { managementDb = null }: { managementDb?: DbExecutor | null } = {},
): Promise<BestEffortDeliveryResult> => {
  let payload: AdminSecurityPayload;
  try {
    payload = createAdminSecurityPayload(entry);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'admin_security_event_delivery_failed',
        action: entry.action,
        error: serializeError(error),
      }),
    );
    return {
      stored: false,
      queued: false,
      error: serializeError(error),
    };
  }

  try {
    const result = await deliverAdminSecurityEvent(db, payload);
    return {
      stored: result.rowsAffected !== 0,
      queued: false,
      dropped: false,
    };
  } catch (error) {
    try {
      const queuedId = await enqueueEventDelivery(
        managementDb || getManagementDb(),
        {
          destination: 'admin_security',
          payload,
          error,
        },
      );
      if (!queuedId) return { stored: false, queued: false, dropped: true };
      return { stored: false, queued: true };
    } catch (queueError) {
      console.error(
        JSON.stringify({
          event: 'admin_security_event_delivery_failed',
          action: entry.action,
          error: serializeError(error),
          queueError: serializeError(queueError),
        }),
      );
      return { stored: false, queued: false, error: serializeError(error) };
    }
  }
};
