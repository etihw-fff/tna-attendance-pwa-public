import { z } from 'zod';
import { COMPANY_PLAN_CODES } from '../utils/companyPlans';
import {
  COMPANY_STATUSES,
  INTERNAL_API_LOG_STATUSES,
} from '../utils/runtimeContracts';

const nonEmptyString = z.string().min(1);
const okSchema = z.literal(true);
const companyStatusSchema = z.enum(COMPANY_STATUSES);
const planCodeSchema = z.enum(COMPANY_PLAN_CODES);
const internalApiLogStatusSchema = z.enum(INTERNAL_API_LOG_STATUSES);

const adminCompanyHostSourceSchema = z
  .object({
    id: nonEmptyString,
    displayName: nonEmptyString,
    loginName: nonEmptyString,
    isActive: z.boolean(),
  })
  .strict();

const adminCompanyInternalApiLogSchema = z
  .object({
    requestId: nonEmptyString,
    action: nonEmptyString,
    status: internalApiLogStatusSchema,
    updatedAt: z.number().int().nonnegative(),
    errorCode: z.string().nullable(),
    errorMessage: z.string().nullable(),
  })
  .strict();

const adminCompanyListItemSchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    status: companyStatusSchema,
    activeUserCount: z.number().int().nonnegative(),
    userLimit: z.number().int().positive().nullable(),
    planCode: planCodeSchema,
    closingDayEnabled: z.boolean(),
    timeRoundingEnabled: z.boolean(),
    overtimeFeatureEnabled: z.boolean(),
    dbName: nonEmptyString.nullable(),
    provisionedBy: nonEmptyString,
    suspendedReason: z.string().nullable(),
  })
  .strict();

const adminCompanyDetailSchema = adminCompanyListItemSchema
  .omit({ dbName: true })
  .extend({
    generationId: nonEmptyString,
    suspendedAt: z.number().int().nonnegative().nullable(),
    updatedAt: z.number().int().nonnegative(),
    hosts: z.array(adminCompanyHostSourceSchema),
    createdAt: z.number().int().nonnegative(),
    internalApiLogs: z.array(adminCompanyInternalApiLogSchema),
  })
  .strict();

export const adminCompanyListResponseSchema = z
  .object({ ok: okSchema, companies: z.array(adminCompanyListItemSchema) })
  .strict();

export const adminCompanyResponseSchema = z
  .object({ ok: okSchema, company: adminCompanyDetailSchema })
  .strict();

export const adminNewCompanyResponseSchema = z
  .object({
    ok: okSchema,
    company: z.object({ id: nonEmptyString }).strict(),
  })
  .strict();

const deletedCompanyDatabaseSchema = z
  .object({
    dbName: nonEmptyString,
    claimed: z.boolean(),
    pending: z.boolean(),
  })
  .strict();

export const adminCompanyDeleteResponseSchema = z
  .object({
    ok: okSchema,
    deleted: z.literal(true),
    companyId: nonEmptyString,
    deletedCompanyDatabase: deletedCompanyDatabaseSchema.nullable(),
  })
  .strict();

export type AdminCompanyHostSource = z.infer<
  typeof adminCompanyHostSourceSchema
>;
export type AdminCompanyDetail = z.infer<typeof adminCompanyDetailSchema>;
export type AdminCompanyListResponse = z.infer<
  typeof adminCompanyListResponseSchema
>;
export type AdminCompanyResponse = z.infer<typeof adminCompanyResponseSchema>;
export type AdminNewCompanyResponse = z.infer<
  typeof adminNewCompanyResponseSchema
>;
export type AdminCompanyDeleteResponse = z.infer<
  typeof adminCompanyDeleteResponseSchema
>;
