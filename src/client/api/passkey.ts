import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { z } from 'zod';
import { ClientApiError, requestJson } from './core';
import {
  forgetLocalPasskey,
  rememberLocalPasskey,
} from '../../features/auth/localPasskeys';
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
  registration = false,
): Promise<T> => {
  try {
    return await operation();
  } catch (error) {
    if (registration && error instanceof Error) {
      if (error.name === 'InvalidStateError') {
        throw new ClientApiError('このパスキーは登録済みです。', {
          code: 'passkey_already_registered',
        });
      }
      if (error.name === 'NotAllowedError') {
        throw new Error(
          'パスキー登録が完了しませんでした（NotAllowedError）。',
        );
      }
      throw new Error('パスキー登録に失敗しました (' + error.name + ')。');
    }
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
  try {
    const result = await requestJson(
      '/api/auth/passkey/login/verify',
      { method: 'POST', body: response, suppressSessionInvalid: true },
      isAuthSession,
    );
    rememberLocalPasskey(response.id);
    return result;
  } catch (error) {
    if (
      error instanceof ClientApiError &&
      ['passkey_invalid', 'passkey_account_invalid'].includes(error.code)
    ) {
      forgetLocalPasskey(response.id);
    }
    throw error;
  }
};

export const registerPasskey = async (): Promise<void> => {
  const { options } = await requestJson(
    '/api/auth/passkey/register/options',
    { method: 'POST' },
    isRegistrationOptions,
  );
  const response = await runDeviceVerification(
    () => startRegistration({ optionsJSON: options }),
    true,
  );
  await requestJson(
    '/api/auth/passkey/register/verify',
    { method: 'POST', body: response },
    isSimpleSuccessResponse,
  );
  rememberLocalPasskey(response.id);
};

const registeredSchema = z
  .object({
    ok: z.literal(true),
    registered: z.boolean(),
    credentialIds: z.array(z.string().min(1)),
  })
  .strict();

export const fetchAccountPasskeyRegistration = async () => {
  const result = await requestJson(
    '/api/auth/passkey/registered?details=1',
    { method: 'POST' },
    (payload): payload is ApiObject & z.infer<typeof registeredSchema> =>
      registeredSchema.safeParse(payload).success,
  );
  return result.credentialIds;
};

export const confirmExistingPasskey = async (): Promise<void> => {
  const { options } = await requestJson(
    '/api/auth/passkey/confirm/options',
    { method: 'POST' },
    isAuthenticationOptions,
  );
  const response = await runDeviceVerification(() =>
    startAuthentication({ optionsJSON: options }),
  );
  await requestJson(
    '/api/auth/passkey/confirm/verify',
    { method: 'POST', body: response },
    isSimpleSuccessResponse,
  );
  rememberLocalPasskey(response.id);
};

export const revokeUserPasskeys = (userId: string): Promise<ApiObject> =>
  requestJson('/api/host/passkeys', {
    method: 'POST',
    body: { userId, action: 'revoke' },
  });

const revokedSchema = z
  .object({
    ok: z.literal(true),
    rpId: z.string().min(1),
    credentialIds: z.array(z.string().min(1)),
  })
  .strict();

export const revokeOwnPasskeys = async (): Promise<void> => {
  const result = await requestJson(
    '/api/auth/passkey/revoke',
    { method: 'POST' },
    (payload): payload is ApiObject & z.infer<typeof revokedSchema> =>
      revokedSchema.safeParse(payload).success,
  );
  for (const id of result.credentialIds) {
    forgetLocalPasskey(id);
    // A supported passkey provider may remove the now-invalid credential.
    // Server-side revocation remains authoritative even if this fails.
    try {
      if (
        typeof PublicKeyCredential !== 'undefined' &&
        'signalUnknownCredential' in PublicKeyCredential &&
        typeof PublicKeyCredential.signalUnknownCredential === 'function'
      ) {
        void Promise.resolve(
          PublicKeyCredential.signalUnknownCredential({
            rpId: result.rpId,
            credentialId: id,
          }),
        ).catch(() => undefined);
      }
    } catch {
      // The provider may not support the Signal API.
    }
  }
};
