import { z } from 'zod';

const hostCompanySettingsBodySchema = z
  .object({
    currentCompanyId: z.string().optional(),
    companyId: z.string().optional(),
    companyName: z.string().optional(),
    hostDisplayName: z.string().optional(),
    hostLoginId: z.string().optional(),
    hostPin: z.string().optional(),
  })
  .strict();

export const hostBreakSettingsRequestBodySchema = z
  .object({
    companyId: z.string(),
    breakInputMode: z.string(),
    breakPresetMinutes: z.string().optional(),
  })
  .strict();

export const hostClosingDaySettingsRequestBodySchema = z
  .object({
    companyId: z.string(),
    closingDay: z.unknown(),
  })
  .strict();

export const hostTimeRoundingSettingsRequestBodySchema = z
  .object({
    companyId: z.string(),
    timeRoundingMinutes: z.unknown(),
  })
  .strict();

export const hostOvertimeSettingsRequestBodySchema = z
  .object({
    companyId: z.string(),
    overtimeStartTime: z.string(),
    effectiveFrom: z.string().optional(),
  })
  .strict();

export const hostUserCreateRequestBodySchema = z
  .object({
    companyId: z.string().optional(),
    displayName: z.string().optional(),
    loginName: z.string().optional(),
    pin: z.string().optional(),
  })
  .strict();

export const hostUserUpdateRequestBodySchema = z
  .object({
    expectedUpdatedAt: z.number().int().nonnegative(),
    displayName: z.string().optional(),
    loginName: z.string().optional(),
    pin: z.string().optional(),
  })
  .strict();

export const hostCompanySettingsRequestBodySchema =
  hostCompanySettingsBodySchema;
