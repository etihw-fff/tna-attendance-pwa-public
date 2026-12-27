import { z } from 'zod';
import { assertValidCompanyGenerationId } from '../companyGeneration';

const adminSensitiveVerificationFields = {
  adminPassword: z.string(),
  mfaCode: z.string(),
};

const adminCompanyGenerationIdSchema = z
  .string()
  .transform((value) => assertValidCompanyGenerationId(value));

const adminCreateHostSchema = z
  .object({
    displayName: z.string(),
    loginName: z.string(),
    pin: z.string(),
  })
  .strict();

const adminUpdateHostSchema = z
  .object({
    id: z.string(),
    displayName: z.string(),
    loginName: z.string(),
    pin: z.string(),
    deactivate: z.boolean(),
  })
  .strict();

export const adminCompanyCreateRequestBodySchema = z
  .object({
    companyId: z.string(),
    name: z.string(),
    planCode: z.string(),
    closingDayEnabled: z.boolean(),
    timeRoundingEnabled: z.boolean(),
    overtimeEnabled: z.boolean(),
    hosts: z.array(adminCreateHostSchema),
    ...adminSensitiveVerificationFields,
  })
  .strict();

export const adminCompanyUpdateRequestBodySchema = z
  .object({
    expectedCompanyGenerationId: adminCompanyGenerationIdSchema,
    expectedCompanyUpdatedAt: z.number().int().nonnegative(),
    name: z.string(),
    planCode: z.string(),
    closingDayEnabled: z.boolean(),
    timeRoundingEnabled: z.boolean(),
    overtimeEnabled: z.boolean(),
    hosts: z.array(adminUpdateHostSchema),
    adminPassword: z.string().optional(),
    mfaCode: z.string().optional(),
  })
  .strict();

export const adminCompanyStatusRequestBodySchema = z
  .object({
    action: z.enum(['suspend', 'reactivate']),
    reason: z.string(),
    expectedCompanyGenerationId: adminCompanyGenerationIdSchema,
    ...adminSensitiveVerificationFields,
  })
  .strict();

export const adminCompanyDeleteRequestBodySchema = z
  .object({
    confirmCompanyId: z.string(),
    expectedCompanyGenerationId: adminCompanyGenerationIdSchema,
    ...adminSensitiveVerificationFields,
  })
  .strict();
