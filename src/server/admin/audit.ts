import { isUnknownRecord } from '../../utils/unknownRecord';
import { hasOwn } from '../http';
import { createId } from '../id';
import type { DbExecutor } from '../db/types';
import { deliverAdminAuditRecord } from './eventDelivery';

export type AdminAuditEntry = {
  sessionId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
  createdAt?: number;
};
type AdminAuditPayload = {
  id: string;
  sessionId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  companyGenerationId: string;
  beforeJson: string | null;
  afterJson: string | null;
  createdAt: number;
};

const toRecord = (value: unknown): Record<string, unknown> | null =>
  isUnknownRecord(value) ? Object.fromEntries(Object.entries(value)) : null;

const readSnapshotGenerationId = (value: unknown): string => {
  const generationId = toRecord(value)?.generationId;
  return typeof generationId === 'string' ? generationId.trim() : '';
};

const withoutSnapshotGeneration = (value: unknown): unknown => {
  const record = toRecord(value);
  if (!record || !hasOwn(record, 'generationId')) return value;
  const { generationId: _generationId, ...rest } = record;
  return rest;
};

export const createAdminAuditPayload = ({
  sessionId = null,
  action,
  targetType,
  targetId,
  before = null,
  after = null,
  createdAt = Date.now(),
}: AdminAuditEntry): AdminAuditPayload => {
  const companyGenerationId =
    targetType === 'company'
      ? readSnapshotGenerationId(after) || readSnapshotGenerationId(before)
      : '';
  return {
    id: createId('admin_log'),
    sessionId,
    action,
    targetType,
    targetId,
    companyGenerationId,
    beforeJson:
      before === null || before === undefined
        ? null
        : JSON.stringify(withoutSnapshotGeneration(before)),
    afterJson:
      after === null || after === undefined
        ? null
        : JSON.stringify(withoutSnapshotGeneration(after)),
    createdAt,
  };
};

const deliverAdminAuditPayload = async (
  db: DbExecutor,
  payload: AdminAuditPayload,
): Promise<void> => {
  await deliverAdminAuditRecord(db, {
    ...payload,
    companyGenerationId: payload.companyGenerationId || null,
  });
};

export const writeAdminAuditLog = async (
  db: DbExecutor,
  entry: AdminAuditEntry,
): Promise<void> => {
  await deliverAdminAuditPayload(db, createAdminAuditPayload(entry));
};
