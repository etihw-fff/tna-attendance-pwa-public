import { z } from 'zod';
import { SECURITY_EVENT_OUTCOMES } from '../utils/securityEventContracts';

const ADMIN_SECURITY_EVENT_SOURCES = ['admin', 'management'] as const;
const securityEventOutcomeSchema = z.enum(SECURITY_EVENT_OUTCOMES);
const adminSecurityEventSourceSchema = z.enum(ADMIN_SECURITY_EVENT_SOURCES);
const recoveryCodeSchema = z.string().min(1);
const recoveryCodesSchema = z.array(recoveryCodeSchema).min(1);

const adminSecuritySessionSchema = z
  .object({
    id: z.string().min(1),
    current: z.boolean(),
    expiresAt: z.number().int().nonnegative(),
    createdAt: z.number().int().nonnegative(),
    lastSeenAt: z.number().int().nonnegative(),
  })
  .strict();

const adminSecurityEventSchema = z
  .object({
    id: z.string().min(1),
    source: adminSecurityEventSourceSchema,
    action: z.string().min(1),
    outcome: securityEventOutcomeSchema,
    created_at: z.number().int().nonnegative(),
  })
  .strict();

export const adminLoginResponseSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      mfaSetupRequired: z.literal(true),
      setupSecret: z.string().min(1),
    })
    .strict(),
  z
    .object({
      ok: z.literal(true),
      mfaRequired: z.literal(true),
    })
    .strict(),
  z
    .object({
      ok: z.literal(true),
      recoveryCodes: recoveryCodesSchema.nullable(),
    })
    .strict(),
]);

export const adminSessionsResponseSchema = z
  .object({
    ok: z.literal(true),
    sessions: z.array(adminSecuritySessionSchema),
  })
  .strict();

export const adminSecurityEventsResponseSchema = z
  .object({
    ok: z.literal(true),
    events: z.array(adminSecurityEventSchema),
  })
  .strict();

export const adminRecoveryCodesResponseSchema = z
  .object({
    ok: z.literal(true),
    recoveryCodes: recoveryCodesSchema,
  })
  .strict();

export type AdminLoginResponse = z.infer<typeof adminLoginResponseSchema>;
export type AdminSecuritySession = z.infer<typeof adminSecuritySessionSchema>;
export type AdminSecurityEvent = z.infer<typeof adminSecurityEventSchema>;
export type AdminSessionsResponse = z.infer<typeof adminSessionsResponseSchema>;
export type AdminSecurityEventsResponse = z.infer<
  typeof adminSecurityEventsResponseSchema
>;
export type AdminRecoveryCodesResponse = z.infer<
  typeof adminRecoveryCodesResponseSchema
>;
