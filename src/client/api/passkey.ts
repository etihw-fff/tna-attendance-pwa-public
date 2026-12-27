import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { z } from 'zod';
import { requestJson } from './core';
import { isSimpleSuccessResponse } from './responseValidation';
import { authSessionResponseSchema } from './schemas';
import type { ApiObject, AuthSessionResponse } from './types';

type AuthenticationOptions = Parameters<
  typeof startAuthentication
>[0]['optionsJSON'];
type RegistrationOptions = Parameters<
  typeof startRegistration
>[0]['optionsJSON'];

const statusSchema = z
  .object({ ok: z.literal(true), enabled: z.boolean() })
  .strict();
const challengeOptionsSchema = z
  .object({
    challenge: z.string().min(1),
    timeout: z.number().positive().optional(),
  })
  .passthrough();
const authenticationOptionsSchema = z
  .object({
    ok: z.literal(true),
    options: challengeOptionsSchema.extend({
      rpId: z.string().min(1),
      userVerification: z.literal('required'),
    }),
  })
  .strict();
const registrationOptionsSchema = z
  .object({
    ok: z.literal(true),
    options: challengeOptionsSchema.extend({
      rp: z.object({ id: z.string().min(1), name: z.string().min(1) }),
      user: z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        displayName: z.string().min(1),
      }),
      pubKeyCredParams: z
        .array(
          z.object({
            type: z.literal('public-key'),
            alg: z.number().int(),
          }),
        )
        .min(1),
      authenticatorSelection: z.object({
        residentKey: z.literal('required'),
        userVerification: z.literal('required'),
      }),
    }),
  })
  .strict();

const isStatus = (
  payload: ApiObject,
): payload is ApiObject & z.infer<typeof statusSchema> =>
  statusSchema.safeParse(payload).success;
const isAuthenticationOptions = (
  payload: ApiObject,
): payload is ApiObject & { options: AuthenticationOptions } =>
  authenticationOptionsSchema.safeParse(payload).success;
const isRegistrationOptions = (
  payload: ApiObject,
): payload is ApiObject & { options: RegistrationOptions } =>
  registrationOptionsSchema.safeParse(payload).success;
const isAuthSession = (
  payload: ApiObject,
): payload is ApiObject & AuthSessionResponse =>
  authSessionResponseSchema.safeParse(payload).success;

export const fetchPasskeyAvailability = async (
  requireBrowser = true,
): Promise<boolean> => {
  if (requireBrowser && !browserSupportsWebAuthn()) return false;
  const result = await requestJson(
    '/api/auth/passkey/status',
    { suppressSessionInvalid: true },
    isStatus,
  );
  return result.enabled;
};

const runDeviceVerification = async <T>(
  operation: () => Promise<T>,
): Promise<T> => {
  try {
    return await operation();
  } catch {
    throw new Error(
      '端末での本人確認を完了できませんでした。もう一度お試しください。',
    );
  }
};

export const loginWithPasskey = async (): Promise<AuthSessionResponse> => {
  const { options } = await requestJson(
    '/api/auth/passkey/login/options',
    { method: 'POST', suppressSessionInvalid: true },
    isAuthenticationOptions,
  );
  const response = await runDeviceVerification(() =>
    startAuthentication({ optionsJSON: options }),
  );
  return requestJson(
    '/api/auth/passkey/login/verify',
    { method: 'POST', body: response, suppressSessionInvalid: true },
    isAuthSession,
  );
};

export const registerPasskey = async (grant: string): Promise<void> => {
  const { options } = await requestJson(
    '/api/auth/passkey/register/options',
    { method: 'POST', body: { grant } },
    isRegistrationOptions,
  );
  const response = await runDeviceVerification(() =>
    startRegistration({ optionsJSON: options }),
  );
  await requestJson(
    '/api/auth/passkey/register/verify',
    { method: 'POST', body: response },
    isSimpleSuccessResponse,
  );
};

const managementResponseSchema = z
  .object({
    ok: z.literal(true),
    grant: z
      .object({
        token: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
        expiresAt: z.number().int().positive(),
      })
      .strict()
      .nullable(),
  })
  .strict();

export type PasskeyManagementResponse = z.infer<
  typeof managementResponseSchema
>;
export const isPasskeyManagementResponse = (
  payload: ApiObject,
): payload is ApiObject & PasskeyManagementResponse =>
  managementResponseSchema.safeParse(payload).success;

export const manageUserPasskeys = (
  userId: string,
  action: 'issue' | 'revoke',
): Promise<PasskeyManagementResponse> =>
  requestJson(
    '/api/host/passkeys',
    {
      method: 'POST',
      body: { userId, action },
    },
    isPasskeyManagementResponse,
  );
