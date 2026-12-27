import { assertManagementSchemaReady } from '../db/managementSchema';
import {
  readNullableDbString,
  readRequiredDbEnum,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import type { DbExecutor } from '../db/types';
import { COMPANY_DATABASE_CLEANUP_STATUSES } from './companyDatabaseCleanup';
import { OVERTIME_RECONCILIATION_STATUSES } from '../overtimePolicies';
import { EVENT_OUTBOX_DESTINATIONS } from '../security/eventOutbox';
import { SESSION_ACTOR_TYPES } from '../../utils/runtimeContracts';
import type { AdminOperationsSection } from '../../utils/adminOperationsContract';

const serializeCleanupRow = (row: Record<string, unknown>) => ({
  id: readRequiredDbNonEmptyString(row.id, 'company_database_cleanups.id'),
  company_id: readNullableDbString(
    row.company_id,
    'company_database_cleanups.company_id',
  ),
  operation: readRequiredDbNonEmptyString(
    row.operation,
    'company_database_cleanups.operation',
  ),
  status: readRequiredDbEnum(
    row.status,
    'company_database_cleanups.status',
    COMPANY_DATABASE_CLEANUP_STATUSES,
  ),
  last_error: readNullableDbString(
    row.last_error,
    'company_database_cleanups.last_error',
  ),
  updated_at: readRequiredDbInteger(
    row.updated_at,
    'company_database_cleanups.updated_at',
  ),
});

const serializeOvertimeRow = (row: Record<string, unknown>) => ({
  id: readRequiredDbNonEmptyString(row.id, 'overtime_reconciliation_jobs.id'),
  company_id: readRequiredDbNonEmptyString(
    row.company_id,
    'overtime_reconciliation_jobs.company_id',
  ),
  effective_from: readRequiredDbNonEmptyString(
    row.effective_from,
    'overtime_reconciliation_jobs.effective_from',
  ),
  status: readRequiredDbEnum(
    row.status,
    'overtime_reconciliation_jobs.status',
    OVERTIME_RECONCILIATION_STATUSES,
  ),
  last_error: readNullableDbString(
    row.last_error,
    'overtime_reconciliation_jobs.last_error',
  ),
  updated_at: readRequiredDbInteger(
    row.updated_at,
    'overtime_reconciliation_jobs.updated_at',
  ),
});

const serializeUnknownOperationRow = (row: Record<string, unknown>) => ({
  request_id: readRequiredDbNonEmptyString(
    row.request_id,
    'internal_api_logs.request_id',
  ),
  action: readRequiredDbNonEmptyString(row.action, 'internal_api_logs.action'),
  company_id: readNullableDbString(
    row.company_id,
    'internal_api_logs.company_id',
  ),
  error_code: readNullableDbString(
    row.error_code,
    'internal_api_logs.error_code',
  ),
  error_message: readNullableDbString(
    row.error_message,
    'internal_api_logs.error_message',
  ),
  updated_at: readRequiredDbInteger(
    row.updated_at,
    'internal_api_logs.updated_at',
  ),
});

const serializeEventOutboxRow = (row: Record<string, unknown>) => ({
  id: readRequiredDbNonEmptyString(row.id, 'event_delivery_outbox.id'),
  destination: readRequiredDbEnum(
    row.destination,
    'event_delivery_outbox.destination',
    EVENT_OUTBOX_DESTINATIONS,
  ),
  attempt_count: readRequiredDbInteger(
    row.attempt_count,
    'event_delivery_outbox.attempt_count',
  ),
  last_error: readNullableDbString(
    row.last_error,
    'event_delivery_outbox.last_error',
  ),
  updated_at: readRequiredDbInteger(
    row.updated_at,
    'event_delivery_outbox.updated_at',
  ),
});

const serializeWriteLeaseRow = (row: Record<string, unknown>) => ({
  id: readRequiredDbNonEmptyString(row.id, 'company_write_leases.id'),
  company_id: readRequiredDbNonEmptyString(
    row.company_id,
    'company_write_leases.company_id',
  ),
  actor_type:
    row.actor_type === null
      ? null
      : readRequiredDbEnum(
          row.actor_type,
          'company_write_leases.actor_type',
          SESSION_ACTOR_TYPES,
        ),
  actor_id: readNullableDbString(row.actor_id, 'company_write_leases.actor_id'),
  purpose: readRequiredDbNonEmptyString(
    row.purpose,
    'company_write_leases.purpose',
  ),
  expires_at: readRequiredDbInteger(
    row.expires_at,
    'company_write_leases.expires_at',
  ),
});

const serializeMaintenanceStateRow = (row: Record<string, unknown>) => ({
  key: readRequiredDbNonEmptyString(row.key, 'maintenance_state.key'),
  value: readNullableDbString(row.value, 'maintenance_state.value'),
  updated_at: readRequiredDbInteger(
    row.updated_at,
    'maintenance_state.updated_at',
  ),
});

const readCompanyDatabaseCleanups = async (db: DbExecutor) =>
  (
    await db.execute({
      sql: `SELECT id, company_id, operation, status, last_error, updated_at
            FROM company_database_cleanups
            WHERE status != 'completed'
            ORDER BY updated_at ASC LIMIT 100`,
      args: [],
    })
  ).rows.map(serializeCleanupRow);

const readOvertimeReconciliations = async (db: DbExecutor) =>
  (
    await db.execute({
      sql: `SELECT id, company_id, effective_from, status, last_error, updated_at
            FROM overtime_reconciliation_jobs
            WHERE status != 'completed'
            ORDER BY updated_at ASC LIMIT 100`,
      args: [],
    })
  ).rows.map(serializeOvertimeRow);

const readUnknownInternalOperations = async (db: DbExecutor) =>
  (
    await db.execute({
      sql: `SELECT request_id, action, company_id, error_code, error_message, updated_at
            FROM internal_api_logs
            WHERE status = 'unknown'
            ORDER BY updated_at DESC LIMIT 100`,
      args: [],
    })
  ).rows.map(serializeUnknownOperationRow);

const readMaintenanceState = async (db: DbExecutor) =>
  (
    await db.execute({
      sql: 'SELECT key, value, updated_at FROM maintenance_state ORDER BY key',
      args: [],
    })
  ).rows.map(serializeMaintenanceStateRow);

const readActiveWriteLeases = async (db: DbExecutor, now: number) =>
  (
    await db.execute({
      sql: `SELECT id, company_id, actor_type, actor_id, purpose, expires_at
            FROM company_write_leases
            WHERE expires_at > ?
            ORDER BY expires_at ASC LIMIT 100`,
      args: [now],
    })
  ).rows.map(serializeWriteLeaseRow);

const readEventDeliveryOutbox = async (db: DbExecutor) =>
  (
    await db.execute({
      sql: `SELECT id, destination, attempt_count, last_error, updated_at
            FROM event_delivery_outbox
            ORDER BY updated_at ASC LIMIT 100`,
      args: [],
    })
  ).rows.map(serializeEventOutboxRow);

export const readAdminOperationsSection = async (
  db: DbExecutor,
  section: AdminOperationsSection,
  now = Date.now(),
) => {
  await assertManagementSchemaReady(db);
  switch (section) {
    case 'maintenanceState':
      return { section, items: await readMaintenanceState(db) };
    case 'companyDatabaseCleanups':
      return { section, items: await readCompanyDatabaseCleanups(db) };
    case 'overtimeReconciliations':
      return { section, items: await readOvertimeReconciliations(db) };
    case 'unknownInternalOperations':
      return { section, items: await readUnknownInternalOperations(db) };
    case 'eventDeliveryOutbox':
      return { section, items: await readEventDeliveryOutbox(db) };
    case 'activeWriteLeases':
      return { section, items: await readActiveWriteLeases(db, now) };
  }
};

export const readAdminOperationsHealth = async (
  db: DbExecutor,
  now = Date.now(),
) => {
  await assertManagementSchemaReady(db);
  const [
    companyDatabaseCleanups,
    overtimeReconciliations,
    unknownInternalOperations,
    maintenanceState,
    activeWriteLeases,
    eventDeliveryOutbox,
  ] = await Promise.all([
    readCompanyDatabaseCleanups(db),
    readOvertimeReconciliations(db),
    readUnknownInternalOperations(db),
    readMaintenanceState(db),
    readActiveWriteLeases(db, now),
    readEventDeliveryOutbox(db),
  ]);

  return {
    companyDatabaseCleanups,
    overtimeReconciliations,
    unknownInternalOperations,
    activeWriteLeases,
    eventDeliveryOutbox,
    maintenanceState,
  };
};
