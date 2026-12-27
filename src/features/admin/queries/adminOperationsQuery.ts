import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { adminRequest } from '../../../admin/client';
import type { AdminApiPayload } from '../../../admin/client';
import { isValidISOCalendarDate } from '../../../utils/dateTime';
import type { AdminOperationsSection } from '../../../utils/adminOperationsContract';
import {
  COMPANY_DATABASE_CLEANUP_STATUSES,
  EVENT_OUTBOX_DESTINATIONS,
  MAINTENANCE_RUN_STATUSES,
  OVERTIME_RECONCILIATION_STATUSES,
  SESSION_ACTOR_TYPES,
} from '../../../utils/runtimeContracts';

const nonEmptyString = z.string().min(1);
const timestamp = z.number().int().nonnegative();
const nonNegativeInteger = z.number().int().nonnegative();
const cleanupStatus = z.enum(COMPANY_DATABASE_CLEANUP_STATUSES);
const overtimeStatus = z.enum(OVERTIME_RECONCILIATION_STATUSES);

const cleanupSchema = z
  .object({
    id: nonEmptyString,
    company_id: nonEmptyString.nullable(),
    operation: nonEmptyString,
    status: cleanupStatus,
    last_error: z.string().nullable(),
    updated_at: timestamp,
  })
  .strict();

const overtimeSchema = z
  .object({
    id: nonEmptyString,
    company_id: nonEmptyString,
    effective_from: z.string().refine(isValidISOCalendarDate),
    status: overtimeStatus,
    last_error: z.string().nullable(),
    updated_at: timestamp,
  })
  .strict();

const unknownOperationSchema = z
  .object({
    request_id: nonEmptyString,
    action: nonEmptyString,
    company_id: nonEmptyString.nullable(),
    error_code: z.string().nullable(),
    error_message: z.string().nullable(),
    updated_at: timestamp,
  })
  .strict();

const eventOutboxSchema = z
  .object({
    id: nonEmptyString,
    destination: z.enum(EVENT_OUTBOX_DESTINATIONS),
    attempt_count: nonNegativeInteger,
    last_error: z.string().nullable(),
    updated_at: timestamp,
  })
  .strict();

const writeLeaseSchema = z
  .object({
    id: nonEmptyString,
    company_id: nonEmptyString,
    actor_type: z.enum(SESSION_ACTOR_TYPES).nullable(),
    actor_id: nonEmptyString.nullable(),
    purpose: nonEmptyString,
    expires_at: timestamp,
  })
  .strict();

const maintenanceStateSchema = z
  .object({
    key: nonEmptyString,
    value: z.string().nullable(),
    updated_at: timestamp,
  })
  .strict();

const maintenanceDetailCountSchema = z
  .object({
    area: nonEmptyString,
    count: nonNegativeInteger,
  })
  .strict();

const adminMaintenanceDetailSchema = z
  .object({
    status: z.enum(MAINTENANCE_RUN_STATUSES),
    ok: z.boolean(),
    failures: z.array(maintenanceDetailCountSchema),
    warnings: z.array(maintenanceDetailCountSchema),
  })
  .strict();

export const adminMaintenanceRunStateSchema = adminMaintenanceDetailSchema
  .extend({
    startedAt: timestamp,
    finishedAt: timestamp,
    complete: z.boolean(),
  })
  .strict();

export const adminMaintenanceResponseSchema = z
  .object({
    ok: z.literal(true),
    result: adminMaintenanceDetailSchema,
  })
  .strict();

const operationsHealthSchema = z
  .object({
    companyDatabaseCleanups: z.array(cleanupSchema),
    overtimeReconciliations: z.array(overtimeSchema),
    unknownInternalOperations: z.array(unknownOperationSchema),
    eventDeliveryOutbox: z.array(eventOutboxSchema),
    activeWriteLeases: z.array(writeLeaseSchema),
    maintenanceState: z.array(maintenanceStateSchema),
  })
  .strict();

const operationsResponseSchema = z
  .object({
    ok: z.literal(true),
    health: operationsHealthSchema,
  })
  .strict();

const operationsSectionResponseSchema = z.discriminatedUnion('section', [
  z
    .object({
      ok: z.literal(true),
      section: z.literal('maintenanceState'),
      items: z.array(maintenanceStateSchema),
    })
    .strict(),
  z
    .object({
      ok: z.literal(true),
      section: z.literal('companyDatabaseCleanups'),
      items: z.array(cleanupSchema),
    })
    .strict(),
  z
    .object({
      ok: z.literal(true),
      section: z.literal('overtimeReconciliations'),
      items: z.array(overtimeSchema),
    })
    .strict(),
  z
    .object({
      ok: z.literal(true),
      section: z.literal('unknownInternalOperations'),
      items: z.array(unknownOperationSchema),
    })
    .strict(),
  z
    .object({
      ok: z.literal(true),
      section: z.literal('eventDeliveryOutbox'),
      items: z.array(eventOutboxSchema),
    })
    .strict(),
  z
    .object({
      ok: z.literal(true),
      section: z.literal('activeWriteLeases'),
      items: z.array(writeLeaseSchema),
    })
    .strict(),
]);

export type OperationsHealth = z.infer<typeof operationsHealthSchema>;
type OperationsResponse = z.infer<typeof operationsResponseSchema>;
export type AdminOperationsSectionResponse = z.infer<
  typeof operationsSectionResponseSchema
>;
export type AdminMaintenanceStateEntry = z.infer<typeof maintenanceStateSchema>;
export type AdminMaintenanceDetail = z.infer<
  typeof adminMaintenanceDetailSchema
>;
export type AdminMaintenanceResponse = z.infer<
  typeof adminMaintenanceResponseSchema
>;

const isOperationsResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & OperationsResponse =>
  operationsResponseSchema.safeParse(payload).success;

const isOperationsSectionResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminOperationsSectionResponse =>
  operationsSectionResponseSchema.safeParse(payload).success;

export const fetchAdminOperationsSection = async (
  section: AdminOperationsSection,
): Promise<AdminOperationsSectionResponse> =>
  adminRequest<AdminOperationsSectionResponse>(
    `/api/admin/operations?section=${encodeURIComponent(section)}`,
    {},
    isOperationsSectionResponse,
  );

export const adminOperationsQueryKey = ['admin', 'operations'] as const;

export const adminOperationsQueryOptions = () =>
  queryOptions({
    queryKey: adminOperationsQueryKey,
    queryFn: async (): Promise<OperationsHealth> => {
      const payload = await adminRequest<OperationsResponse>(
        '/api/admin/operations',
        {},
        isOperationsResponse,
      );
      return payload.health;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });
