import type { DbExecutor } from '../db/types';
import {
  readRequiredDbEnum,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import {
  SECURITY_EVENT_OUTCOMES,
  type AdminSecurityEvent,
} from '../../utils/securityEventContracts';

const ADMIN_SECURITY_EVENT_HISTORY_LIMIT = 150;

const serializeSecurityEvent = (
  row: Record<string, unknown>,
  source: AdminSecurityEvent['source'],
): AdminSecurityEvent => ({
  id: readRequiredDbNonEmptyString(row.id, 'security_events.id'),
  source,
  action: readRequiredDbNonEmptyString(row.action, 'security_events.action'),
  outcome: readRequiredDbEnum(
    row.outcome,
    'security_events.outcome',
    SECURITY_EVENT_OUTCOMES,
  ),
  created_at: readRequiredDbInteger(
    row.created_at,
    'security_events.created_at',
  ),
});

export const readAdminSecurityHistory = async (
  adminDb: DbExecutor,
  managementDb: DbExecutor,
  limit = ADMIN_SECURITY_EVENT_HISTORY_LIMIT,
): Promise<AdminSecurityEvent[]> => {
  const [adminEvents, managementEvents] = await Promise.all([
    adminDb.execute({
      sql: 'SELECT id,action,outcome,created_at FROM security_events ORDER BY created_at DESC LIMIT ?',
      args: [limit],
    }),
    managementDb.execute({
      sql: 'SELECT id,action,outcome,created_at FROM security_events ORDER BY created_at DESC LIMIT ?',
      args: [limit],
    }),
  ]);
  return [
    ...adminEvents.rows.map((row) => serializeSecurityEvent(row, 'admin')),
    ...managementEvents.rows.map((row) =>
      serializeSecurityEvent(row, 'management'),
    ),
  ]
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, limit);
};
