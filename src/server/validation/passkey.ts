import { z } from 'zod';

const base64url = z
  .string()
  .min(1)
  .max(65536)
  .regex(/^[A-Za-z0-9_-]+$/u);
const credentialBase = {
  id: base64url,
  rawId: base64url,
  type: z.literal('public-key'),
  authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
  clientExtensionResults: z.object({
    appid: z.boolean().optional(),
    credProps: z.object({ rk: z.boolean().optional() }).optional(),
  }),
};

export const passkeyGrantBodySchema = z
  .object({
    grant: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
  })
  .strict();

export const passkeyRegistrationBodySchema = z
  .object({
    ...credentialBase,
    response: z
      .object({
        clientDataJSON: base64url,
        attestationObject: base64url,
        transports: z
          .array(
            z.enum([
              'ble',
              'cable',
              'hybrid',
              'internal',
              'nfc',
              'smart-card',
              'usb',
            ]),
          )
          .max(16)
          .optional(),
        publicKeyAlgorithm: z.number().int().optional(),
        publicKey: base64url.optional(),
        authenticatorData: base64url.optional(),
      })
      .strict(),
  })
  .strict();

export const passkeyAuthenticationBodySchema = z
  .object({
    ...credentialBase,
    response: z
      .object({
        clientDataJSON: base64url,
        authenticatorData: base64url,
        signature: base64url,
        userHandle: base64url.optional(),
      })
      .strict(),
  })
  .strict();

export const hostPasskeyManagementBodySchema = z
  .object({
    userId: z.string().min(1).max(200),
    action: z.enum(['issue', 'revoke']),
  })
  .strict();

export const adminPasskeyManagementBodySchema = z
  .object({
    companyId: z.string().min(1).max(200),
    companyGenerationId: z.string().min(1).max(200),
    hostId: z.string().min(1).max(200),
    action: z.enum(['issue', 'revoke']),
    adminPassword: z.string().min(1).max(256),
    mfaCode: z.string().min(1).max(16),
  })
  .strict();
