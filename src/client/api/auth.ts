import { ClientApiError, requestJson } from './core';
import { isSimpleSuccessResponse } from './responseValidation';
import { authSessionResponseSchema } from './schemas';
import type { ApiObject, AuthSessionResponse } from './types';

type LoginWithPinInput = {
  loginName: string;
  pin: string;
};

type ReauthenticateHostInput = {
  pin: string;
};

const isAuthSessionResponse = (
  payload: ApiObject,
): payload is ApiObject & AuthSessionResponse =>
  authSessionResponseSchema.safeParse(payload).success;

export const loginWithPin = ({
  loginName,
  pin,
}: LoginWithPinInput): Promise<AuthSessionResponse> =>
  requestJson(
    '/api/auth/login',
    {
      method: 'POST',
      body: { loginName, pin },
    },
    isAuthSessionResponse,
  );

export const logoutSession = (): Promise<{ ok: true }> =>
  requestJson('/api/auth/logout', { method: 'POST' }, isSimpleSuccessResponse);

export const fetchCurrentSession =
  async (): Promise<AuthSessionResponse | null> => {
    try {
      return await requestJson(
        '/api/auth/me',
        { suppressSessionInvalid: true },
        isAuthSessionResponse,
      );
    } catch (error) {
      if (error instanceof ClientApiError && error.status === 401) return null;
      throw error;
    }
  };

export const reauthenticateHost = ({
  pin,
}: ReauthenticateHostInput): Promise<{ ok: true }> =>
  requestJson(
    '/api/auth/reauth',
    {
      method: 'POST',
      body: { pin },
    },
    isSimpleSuccessResponse,
  );
