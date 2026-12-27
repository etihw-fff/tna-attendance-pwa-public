import { z } from 'zod';
import { ApiError } from '../http';

const internalHostSchema = z
  .object({
    displayName: z.string(),
    loginName: z.string(),
    pin: z.string(),
  })
  .strict();

const internalSettingsSchema = z
  .object({
    planCode: z.string().optional(),
    closingDayEnabled: z.boolean().optional(),
    closingDay: z.number().int().nullable().optional(),
    timeRoundingEnabled: z.boolean().optional(),
    timeRoundingMinutes: z.number().int().optional(),
    overtimeEnabled: z.boolean().optional(),
    overtimeStartTime: z.string().optional(),
  })
  .strict();

const internalSettingsUpdateSchema = internalSettingsSchema.omit({
  overtimeStartTime: true,
});

const internalCompanyGenerationIdSchema = z
  .string()
  .refine((value) => value.trim().length > 0);

const internalCompanyInputSchema = z
  .object({
    companyId: z.string(),
    companyName: z.string(),
    billingEmail: z.string(),
    initialHost: internalHostSchema,
    settings: internalSettingsSchema.optional(),
  })
  .strict();

const internalCompanyReplaceInputSchema = internalCompanyInputSchema.extend({
  companyGenerationId: internalCompanyGenerationIdSchema,
});

const internalSuspendInputSchema = z
  .object({
    companyGenerationId: internalCompanyGenerationIdSchema,
    reason: z.string().optional(),
  })
  .strict();

const internalReactivateInputSchema = z
  .object({
    companyGenerationId: internalCompanyGenerationIdSchema,
    reason: z.string().optional(),
    hostPin: z.string().optional(),
  })
  .strict();

const internalSettingsUpdateInputSchema = z
  .object({
    companyGenerationId: internalCompanyGenerationIdSchema,
    companyName: z.string().optional(),
    settings: internalSettingsUpdateSchema.optional(),
  })
  .strict();

const internalEmailStatusInputSchema = z
  .object({
    email: z.string(),
  })
  .strict();

type CreateSchema = typeof internalCompanyInputSchema;
type ReplaceSchema = typeof internalCompanyReplaceInputSchema;
type EmailStatusSchema = typeof internalEmailStatusInputSchema;
type ActionBodyMap = {
  'company.suspend': z.infer<typeof internalSuspendInputSchema>;
  'company.reactivate': z.infer<typeof internalReactivateInputSchema>;
  'company.settings.update': z.infer<typeof internalSettingsUpdateInputSchema>;
  'company.replace': z.infer<typeof internalCompanyReplaceInputSchema>;
};
type Action = keyof ActionBodyMap;
type ActionBody<A extends Action> = ActionBodyMap[A];

export type InternalCompanyCreateBody = z.infer<CreateSchema>;
export type InternalCompanyReplaceBody = z.infer<ReplaceSchema>;
export type InternalCompanyReplaceValidationBody = InternalCompanyCreateBody;
export type InternalEmailStatusBody = z.infer<EmailStatusSchema>;
export type InternalCompanyAction = Action;
export type InternalCompanyActionBody<A extends Action> = ActionBody<A>;

const invalidInternalInputRecord = (): ApiError =>
  new ApiError(400, 'request bodyが不正です', 'invalid_request_body');

const parseStrictBody = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value);
  if (!result.success) throw invalidInternalInputRecord();
  return result.data;
};

export const parseInternalCompanyCreateBody = (
  value: unknown,
): InternalCompanyCreateBody =>
  parseStrictBody(internalCompanyInputSchema, value);

export const parseInternalCompanyReplaceValidationBody = (
  value: unknown,
): InternalCompanyReplaceValidationBody =>
  parseStrictBody(internalCompanyInputSchema, value);

export function parseInternalCompanyActionBody<A extends InternalCompanyAction>(
  action: A,
  value: unknown,
): InternalCompanyActionBody<A>;
export function parseInternalCompanyActionBody(
  action: InternalCompanyAction,
  value: unknown,
): InternalCompanyActionBody<InternalCompanyAction> {
  switch (action) {
    case 'company.suspend':
      return parseStrictBody(internalSuspendInputSchema, value);
    case 'company.reactivate':
      return parseStrictBody(internalReactivateInputSchema, value);
    case 'company.settings.update':
      return parseStrictBody(internalSettingsUpdateInputSchema, value);
    case 'company.replace':
      return parseStrictBody(internalCompanyReplaceInputSchema, value);
  }
}

export const parseInternalEmailStatusBody = (
  value: unknown,
): InternalEmailStatusBody =>
  parseStrictBody(internalEmailStatusInputSchema, value);
