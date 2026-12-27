import { isSimpleSuccessResponse } from '../client/api/responseValidation';
import { fetchApiObject, readBrowserCookie } from '../client/api/transport';
import type { ApiObject } from '../client/api/types';
import { clearAdminQueryCache } from '../client/queryClient';
import { beginNetworkActivity } from '../utils/networkActivity';
import { isStandaloneDisplay } from '../utils/pwa';
import { isSafeHttpMethod } from '../utils/httpMethodContract';
import {
  adminLoginResponseSchema,
  type AdminLoginResponse,
} from './securityContracts';

export type AdminApiPayload = ApiObject;

type AdminApiErrorOptions = {
  status?: number;
  code?: string;
  payload?: AdminApiPayload | null;
};

type AdminRequestOptions = {
  method?: string;
  body?: unknown;
};

export type AdminResponseValidator<T> = (
  payload: AdminApiPayload,
) => payload is AdminApiPayload & T;

export type AdminNavigator = {
  push: (href: string) => void;
  replace: (href: string) => void;
};

class AdminApiError extends Error {
  status: number;
  code: string;
  payload: AdminApiPayload | null;

  constructor(
    message: string,
    {
      status = 0,
      code = 'admin_api_error',
      payload = null,
    }: AdminApiErrorOptions = {},
  ) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

const CSRF_KEY = 'tna_admin_csrf';

const isAdminLoginResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminLoginResponse =>
  adminLoginResponseSchema.safeParse(payload).success;

const getAdminCsrfToken = (): string => readBrowserCookie(CSRF_KEY);

const ADMIN_SESSION_INVALID_CODES = new Set([
  'admin_auth_required',
  'admin_session_invalid',
  'admin_session_idle_expired',
]);

const requiresAdminRelogin = (status: number, code: string): boolean =>
  (status === 401 && ADMIN_SESSION_INVALID_CODES.has(code)) ||
  (status === 403 && code === 'admin_csrf_invalid');

export function adminRequest(
  path: string,
  options?: AdminRequestOptions,
): Promise<AdminApiPayload>;
export function adminRequest<T>(
  path: string,
  options: AdminRequestOptions,
  validate: AdminResponseValidator<T>,
): Promise<T>;
export async function adminRequest<T>(
  path: string,
  { method = 'GET', body }: AdminRequestOptions = {},
  validate?: AdminResponseValidator<T>,
): Promise<AdminApiPayload | T> {
  if (!isStandaloneDisplay()) {
    throw new AdminApiError('この管理画面はホーム画面PWAから開いてください', {
      code: 'browser_blocked',
    });
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!isSafeHttpMethod(String(method))) {
    const csrfToken = getAdminCsrfToken();
    if (csrfToken) headers['X-Admin-CSRF'] = csrfToken;
  }
  try {
    const { response, payload } = await fetchApiObject({
      path,
      method,
      headers,
      body,
    });
    const payloadCode = typeof payload?.code === 'string' ? payload.code : '';
    if (!response.ok || payload?.ok === false) {
      if (requiresAdminRelogin(response.status, payloadCode)) {
        clearAdminQueryCache();
        goAdmin('/admin/login', { replace: true });
      }
      const message =
        typeof payload?.error === 'string'
          ? payload.error
          : '処理に失敗しました';
      throw new AdminApiError(message, {
        status: response.status,
        code: payloadCode || 'admin_api_error',
        payload,
      });
    }
    if (!payload || payload.ok !== true) {
      throw new AdminApiError('サーバーから不正な応答を受信しました', {
        status: response.status,
        code: 'invalid_api_response',
        payload,
      });
    }
    const valid = validate
      ? validate(payload)
      : isSimpleSuccessResponse(payload);
    if (!valid) {
      throw new AdminApiError('サーバーから不正な応答を受信しました', {
        status: response.status,
        code: 'invalid_api_response',
        payload,
      });
    }
    return payload;
  } catch (error: unknown) {
    if (error instanceof AdminApiError) throw error;
    throw new AdminApiError('通信に失敗しました', { code: 'network_error' });
  }
}

type AdminLoginInput = {
  password: string;
  mfaCode?: string;
  recoveryCode?: string;
};

export const adminLogin = async ({
  password,
  mfaCode = '',
  recoveryCode = '',
}: AdminLoginInput): Promise<AdminLoginResponse> => {
  const payload = await adminRequest(
    '/api/admin/auth/login',
    {
      method: 'POST',
      body: { password, mfaCode, recoveryCode },
    },
    isAdminLoginResponse,
  );
  clearAdminQueryCache();
  return payload;
};

export const adminLogout = async (): Promise<AdminApiPayload> => {
  const result = await adminRequest('/api/admin/auth/logout', {
    method: 'POST',
  });
  clearAdminQueryCache();
  return result;
};

let adminNavigator: AdminNavigator | null = null;
let endNavigationActivity: (() => void) | null = null;
let navigationActivityTimer = 0;

const beginAdminNavigationActivity = (): void => {
  if (typeof window === 'undefined') return;
  window.clearTimeout(navigationActivityTimer);
  endNavigationActivity?.();
  endNavigationActivity = beginNetworkActivity();
  navigationActivityTimer = window.setTimeout(() => {
    endNavigationActivity?.();
    endNavigationActivity = null;
  }, 1400);
};

export const setAdminNavigator = (
  navigator: AdminNavigator | null,
): (() => void) => {
  adminNavigator = navigator || null;
  return () => {
    if (adminNavigator === navigator) adminNavigator = null;
  };
};

export const goAdmin = (
  href: string,
  { replace = false }: { replace?: boolean } = {},
): void => {
  if (typeof window === 'undefined' || !isStandaloneDisplay()) return;
  const nextUrl = new URL(href, window.location.href);
  if (nextUrl.href === window.location.href) return;
  beginAdminNavigationActivity();
  if (adminNavigator) {
    if (replace) adminNavigator.replace(href);
    else adminNavigator.push(href);
    return;
  }
  if (replace) window.location.replace(href);
  else window.location.assign(href);
};
