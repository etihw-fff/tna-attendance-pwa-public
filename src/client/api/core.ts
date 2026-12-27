import { isSimpleSuccessResponse } from './responseValidation';
import { fetchApiObject, readBrowserCookie } from './transport';
import type { ApiObject } from './types';
import { isSafeHttpMethod } from '../../utils/httpMethodContract';

export class ClientApiError extends Error {
  status: number;
  code: string;
  payload: ApiObject | null;

  constructor(
    message: string,
    {
      status = 0,
      code = 'client_api_error',
      payload = null,
    }: {
      status?: number;
      code?: string;
      payload?: ApiObject | null;
    } = {},
  ) {
    super(message);
    this.name = 'ClientApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

const readApiString = (value: unknown): string =>
  typeof value === 'string' ? value : '';

const readApiMessage = (message: unknown, fallback: string): string =>
  readApiString(message) || fallback;

const notifyCompanySuspended = (message: unknown): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('tna-company-suspended', {
      detail: {
        message: readApiMessage(
          message,
          'この会社は現在利用できません。ログイン画面に戻ります。',
        ),
      },
    }),
  );
};

const SESSION_INVALID_CODES = new Set([
  'auth_required',
  'session_invalid',
  'session_actor_inactive',
  'session_idle_expired',
  'session_state_changed',
]);

const notifySessionInvalid = (message: unknown): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('tna-session-invalid', {
      detail: {
        message: readApiMessage(
          message,
          'ログインの有効期限が切れています。再ログインしてください。',
        ),
      },
    }),
  );
};

export type RequestJsonOptions = {
  method?: string;
  body?: unknown;
  suppressSessionInvalid?: boolean;
  keepalive?: boolean;
};

export type ApiResponseValidator<T> = (
  payload: ApiObject,
) => payload is ApiObject & T;

export function requestJson(
  path: string,
  options?: RequestJsonOptions,
): Promise<ApiObject>;
export function requestJson<T>(
  path: string,
  options: RequestJsonOptions,
  validate: ApiResponseValidator<T>,
): Promise<T>;
export async function requestJson<T>(
  path: string,
  {
    method = 'GET',
    body,
    suppressSessionInvalid = false,
    keepalive = false,
  }: RequestJsonOptions = {},
  validate?: ApiResponseValidator<T>,
): Promise<ApiObject | T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!isSafeHttpMethod(String(method))) {
    const csrfToken = readBrowserCookie('tna_csrf');
    if (csrfToken) headers['X-TNA-CSRF'] = csrfToken;
  }

  try {
    const { response, payload } = await fetchApiObject({
      path,
      method,
      headers,
      body,
      keepalive,
    });
    const payloadCode = readApiString(payload?.code);
    if (!response.ok || payload?.ok === false) {
      if (payloadCode === 'company_suspended') {
        notifyCompanySuspended(payload?.error);
      }
      if (
        !suppressSessionInvalid &&
        response.status === 401 &&
        SESSION_INVALID_CODES.has(payloadCode)
      ) {
        notifySessionInvalid(payload?.error);
      }
      throw new ClientApiError(
        readApiMessage(payload?.error, '処理に失敗しました'),
        {
          status: response.status,
          code: payloadCode || 'api_error',
          payload,
        },
      );
    }
    if (!payload || payload.ok !== true) {
      throw new ClientApiError('サーバーから不正な応答を受信しました', {
        status: response.status,
        code: 'invalid_api_response',
        payload,
      });
    }
    const valid = validate
      ? validate(payload)
      : isSimpleSuccessResponse(payload);
    if (!valid) {
      throw new ClientApiError('サーバーから不正な応答を受信しました', {
        status: response.status,
        code: 'invalid_api_response',
        payload,
      });
    }
    return payload;
  } catch (error) {
    if (error instanceof ClientApiError) throw error;
    throw new ClientApiError('通信に失敗しました。接続を確認してください', {
      code: 'network_error',
    });
  }
}
