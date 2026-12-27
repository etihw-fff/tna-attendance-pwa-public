// Runtime literal sets that cross persistence or client/server boundaries.
export const COMPANY_STATUSES = ['active', 'inactive'] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export const isCompanyStatus = (value: unknown): value is CompanyStatus =>
  typeof value === 'string' &&
  COMPANY_STATUSES.some((status) => status === value);

export const INTERNAL_API_LOG_STATUSES = [
  'processing',
  'succeeded',
  'failed',
  'unknown',
] as const;
export type InternalApiLogStatus = (typeof INTERNAL_API_LOG_STATUSES)[number];

export const COMPANY_DATABASE_CLEANUP_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
] as const;

export const OVERTIME_RECONCILIATION_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
] as const;

export const EVENT_OUTBOX_DESTINATIONS = [
  'admin_security',
  'admin_audit',
] as const;

export const SESSION_ACTOR_TYPES = ['host', 'user'] as const;
export type SessionActorType = (typeof SESSION_ACTOR_TYPES)[number];

export const MAINTENANCE_RUN_STATUSES = [
  'success',
  'incomplete',
  'partial_failure',
] as const;
export type MaintenanceRunStatus = (typeof MAINTENANCE_RUN_STATUSES)[number];

export const EXPORT_LOG_TYPES = ['records', 'summary'] as const;
export type ExportLogType = (typeof EXPORT_LOG_TYPES)[number];
