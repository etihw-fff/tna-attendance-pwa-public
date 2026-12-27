import type { SecurityEventOutcome } from '../../utils/securityEventContracts';
import type { DbExecutor } from '../db/types';

export type AdminSecurityDeliveryRecord = {
  id: string;
  sessionId: string | null;
  companyId: string | null;
  companyGenerationId: string | null;
  action: string;
  outcome: SecurityEventOutcome;
  detailsJson: string | null;
  createdAt: number;
};

export const deliverAdminSecurityRecord = (
  db: DbExecutor,
  payload: AdminSecurityDeliveryRecord,
) =>
  db.execute({
    sql: `INSERT OR IGNORE INTO security_events
          (id, session_id, company_id, company_generation_id, action, outcome, details_json, created_at)
          VALUES (?, (SELECT id FROM admin_sessions WHERE id = ?), ?, ?, ?, ?, ?, ?)`,
    args: [
      payload.id,
      payload.sessionId,
      payload.companyId,
      payload.companyGenerationId,
      payload.action,
      payload.outcome,
      payload.detailsJson,
      payload.createdAt,
    ],
  });

export type AdminAuditDeliveryRecord = {
  id: string;
  sessionId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  companyGenerationId: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  createdAt: number;
};

export const deliverAdminAuditRecord = (
  db: DbExecutor,
  payload: AdminAuditDeliveryRecord,
) =>
  db.execute({
    sql: `INSERT OR IGNORE INTO admin_audit_logs
          (id, session_id, action, target_type, target_id, company_generation_id, before_json, after_json, created_at)
          VALUES (?, (SELECT id FROM admin_sessions WHERE id = ?), ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      payload.id,
      payload.sessionId,
      payload.action,
      payload.targetType,
      payload.targetId,
      payload.companyGenerationId,
      payload.beforeJson,
      payload.afterJson,
      payload.createdAt,
    ],
  });
