import { ApiError } from '../http';
import { getOptionalEnv } from '../env';
import { getManagementDb } from '../db/management';
import { sealCompanyDbToken } from '../security/seal';
import type { DbExecutor } from '../db/types';
import { toUnknownRecord } from '../../utils/unknownRecord';

const API_BASE_URL = 'https://api.turso.tech';
export const TURSO_PLATFORM_TIMEOUT_MS = 15_000;
export const DB_TOKEN_ROTATE_AHEAD_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_DB_TOKEN_EXPIRATION_MS =
  DB_TOKEN_ROTATE_AHEAD_MS + 24 * 60 * 60 * 1000;

type TursoConfig = {
  apiToken: string;
  organizationSlug: string;
  group: string;
  apiBaseUrl: string;
};
type TursoRequestOptions = {
  method?: string;
  body?: unknown;
  allowNotFound?: boolean;
};
type TursoDatabase = { name: string; dbUrl: string };
type TursoToken = { token: string; expiresAt: number };
type ProvisionErrorOptions = {
  status?: number;
  code?: string;
  originalError?: unknown;
  requestedDbName?: string;
  createdDbName?: string;
  outcomeUnknown?: boolean;
};

const normalizeBaseUrl = (value: unknown): string =>
  String(value || API_BASE_URL)
    .trim()
    .replace(/\/+$/u, '');

const normalizeTursoDatabaseName = (value: unknown): string =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/gu, '-')
    .replace(/-+/gu, '-')
    .replace(/^-|-$/gu, '');

const COMPANY_DATABASE_NAME_PREFIX = 'tna-';

export const buildCompanyDatabaseName = (companyId: unknown): string => {
  const base = normalizeTursoDatabaseName(companyId);
  const maxBaseLength = 64 - COMPANY_DATABASE_NAME_PREFIX.length;
  const trimmed = base.slice(0, maxBaseLength).replace(/-$/u, '');
  return trimmed.length >= 1 ? `${COMPANY_DATABASE_NAME_PREFIX}${trimmed}` : '';
};

const assertValidTursoDatabaseName = (dbName: unknown): string => {
  const normalized = normalizeTursoDatabaseName(dbName);
  if (
    normalized !== dbName ||
    !/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/u.test(normalized)
  ) {
    throw new ApiError(
      400,
      'Turso DB名は英小文字・数字・ハイフンで3〜64文字にしてください',
      'invalid_turso_database_name',
    );
  }
  return normalized;
};

const getTursoPlatformConfig = (): TursoConfig => ({
  apiToken: getOptionalEnv('TURSO_PLATFORM_API_TOKEN', ''),
  organizationSlug: getOptionalEnv('TURSO_ORG_SLUG', ''),
  group: getOptionalEnv('TURSO_DATABASE_GROUP', 'default'),
  apiBaseUrl: normalizeBaseUrl(getOptionalEnv('TURSO_API_BASE_URL', '')),
});

const assertTursoPlatformConfigured = (): TursoConfig => {
  const config = getTursoPlatformConfig();
  const missing = [];
  if (!config.apiToken) missing.push('TURSO_PLATFORM_API_TOKEN');
  if (!config.organizationSlug) missing.push('TURSO_ORG_SLUG');
  if (!config.group) missing.push('TURSO_DATABASE_GROUP');
  if (missing.length) {
    throw new ApiError(
      500,
      `Turso Platform API設定が不足しています: ${missing.join(', ')}`,
      'turso_platform_not_configured',
    );
  }
  return config;
};

const parseJson = (text: string): unknown => {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
};

class TursoProvisionError extends ApiError {
  originalError: unknown;
  requestedDbName: string;
  createdDbName: string;
  outcomeUnknown: boolean;
  constructor(
    message: string,
    {
      status = 502,
      code = 'turso_provision_failed',
      originalError = null,
      requestedDbName = '',
      createdDbName = '',
      outcomeUnknown = false,
    }: ProvisionErrorOptions = {},
  ) {
    super(status, message, code);
    this.originalError = originalError;
    this.requestedDbName = requestedDbName;
    this.createdDbName = createdDbName;
    this.outcomeUnknown = outcomeUnknown;
  }
}

class TursoOutcomeUnknownError extends ApiError {
  constructor(status: number, message: string, code: string) {
    super(status, message, code);
    this.name = 'TursoOutcomeUnknownError';
  }
}

const createTimeoutController = (): {
  signal: AbortSignal;
  clear: () => void;
} => {
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    TURSO_PLATFORM_TIMEOUT_MS,
  );
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timeoutId),
  };
};

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError';

const tursoRequest = async (
  path: string,
  { method = 'GET', body, allowNotFound = false }: TursoRequestOptions = {},
): Promise<unknown> => {
  const config = assertTursoPlatformConfigured();
  const timeout = createTimeoutController();
  let response;
  try {
    response = await fetch(`${config.apiBaseUrl}${path}`, {
      method,
      signal: timeout.signal,
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw new TursoOutcomeUnknownError(
        504,
        'Turso APIの応答がタイムアウトしました',
        'turso_platform_request_timeout',
      );
    }
    throw new TursoOutcomeUnknownError(
      502,
      'Turso APIへ接続できませんでした',
      'turso_platform_network_error',
    );
  } finally {
    timeout.clear();
  }
  const payload = parseJson(await response.text());
  const payloadRecord = toUnknownRecord(payload);
  if (allowNotFound && response.status === 404)
    return { ok: false, notFound: true, payload };
  if (!response.ok) {
    const detail =
      payloadRecord.error ||
      payloadRecord.message ||
      payloadRecord.raw ||
      `Turso API error ${response.status}`;
    throw new ApiError(
      response.status >= 400 && response.status < 500 ? response.status : 502,
      `Turso APIで失敗しました: ${detail}`,
      'turso_platform_api_error',
    );
  }
  return payload;
};

const invalidTursoDatabasePayload = (): ApiError =>
  new ApiError(
    502,
    'Turso database response is invalid',
    'turso_database_payload_invalid',
  );

const normalizeTursoDbUrl = (hostname: unknown): string => {
  if (typeof hostname !== 'string') throw invalidTursoDatabasePayload();
  const value = hostname.trim();
  if (!value) throw invalidTursoDatabasePayload();
  const candidate = value.startsWith('libsql://') ? value : `libsql://${value}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw invalidTursoDatabasePayload();
  }
  if (
    parsed.protocol !== 'libsql:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.pathname && parsed.pathname !== '/')
  )
    throw invalidTursoDatabasePayload();
  return candidate;
};

const normalizeDatabasePayload = (
  payload: unknown,
  expectedName: string,
): TursoDatabase => {
  const root = toUnknownRecord(payload);
  const nested = root.database || root.Database || root;
  const database = toUnknownRecord(nested);
  const rawName = database.Name ?? database.name;
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (name !== expectedName) throw invalidTursoDatabasePayload();
  return {
    name,
    dbUrl: normalizeTursoDbUrl(database.Hostname ?? database.hostname),
  };
};

const readTursoDatabase = async (
  dbName: unknown,
): Promise<TursoDatabase | null> => {
  const name = assertValidTursoDatabaseName(dbName);
  const { organizationSlug } = assertTursoPlatformConfigured();
  const payload = await tursoRequest(
    `/v1/organizations/${encodeURIComponent(organizationSlug)}/databases/${encodeURIComponent(name)}`,
    { method: 'GET', allowNotFound: true },
  );
  if (Boolean(toUnknownRecord(payload).notFound)) return null;
  return normalizeDatabasePayload(payload, name);
};

const createTursoDatabase = async (dbName: unknown): Promise<TursoDatabase> => {
  const name = assertValidTursoDatabaseName(dbName);
  const { organizationSlug, group } = assertTursoPlatformConfigured();
  try {
    const payload = await tursoRequest(
      `/v1/organizations/${encodeURIComponent(organizationSlug)}/databases`,
      {
        method: 'POST',
        body: { name, group },
      },
    );
    try {
      return normalizeDatabasePayload(payload, name);
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        error.code !== 'turso_database_payload_invalid'
      )
        throw error;
      throw new TursoProvisionError(error.message, {
        status: error.status,
        code: error.code,
        originalError: error,
        requestedDbName: name,
        createdDbName: name,
      });
    }
  } catch (error) {
    if (!(error instanceof TursoOutcomeUnknownError)) throw error;
    try {
      const existing = await readTursoDatabase(name);
      if (existing) return existing;
    } catch (lookupError) {
      throw new TursoProvisionError(error.message, {
        status: error.status,
        code: error.code,
        originalError: lookupError,
        requestedDbName: name,
        createdDbName: name,
        outcomeUnknown: true,
      });
    }
    throw error;
  }
};

const parseTokenExpirationMs = (value: unknown): number => {
  const text = String(value || '30d')
    .trim()
    .toLowerCase();
  const match = text.match(/^(\d+)(m|h|d|w)$/u);
  if (!match)
    throw new ApiError(
      500,
      'TURSO_DB_TOKEN_EXPIRATIONは例: 30d / 2w で指定してください',
      'invalid_turso_db_token_expiration',
    );
  const n = Number(match[1]);
  const unit = match[2];
  const factor =
    unit === 'm'
      ? 60_000
      : unit === 'h'
        ? 3_600_000
        : unit === 'd'
          ? 86_400_000
          : 604_800_000;
  const expirationMs = n * factor;
  if (
    !Number.isSafeInteger(expirationMs) ||
    expirationMs < MIN_DB_TOKEN_EXPIRATION_MS
  ) {
    throw new ApiError(
      500,
      'TURSO_DB_TOKEN_EXPIRATIONは期限前Rotationの猶予を確保するため8日以上にしてください',
      'turso_db_token_expiration_too_short',
    );
  }
  return expirationMs;
};
const getDatabaseTokenExpiration = (): {
  value: string;
  expirationMs: number;
} => {
  const value = String(
    getOptionalEnv('TURSO_DB_TOKEN_EXPIRATION', '30d'),
  ).trim();
  return { value, expirationMs: parseTokenExpirationMs(value) };
};

const createTursoDatabaseAuthToken = async (
  dbName: unknown,
): Promise<TursoToken> => {
  const name = assertValidTursoDatabaseName(dbName);
  const { organizationSlug } = assertTursoPlatformConfigured();
  const expiration = getDatabaseTokenExpiration();
  const requestedAt = Date.now();
  const payload = await tursoRequest(
    `/v1/organizations/${encodeURIComponent(organizationSlug)}/databases/${encodeURIComponent(name)}/auth/tokens?expiration=${encodeURIComponent(expiration.value)}&authorization=full-access`,
    { method: 'POST' },
  );
  const tokenRecord = toUnknownRecord(payload);
  const token =
    typeof tokenRecord.jwt === 'string' ? tokenRecord.jwt.trim() : '';
  if (!token)
    throw new ApiError(
      502,
      'Turso DB TOKENを取得できませんでした',
      'turso_database_token_missing',
    );
  return { token, expiresAt: requestedAt + expiration.expirationMs };
};

export const rotateCompanyDatabaseAuthToken = async (
  dbName: string,
  {
    managementDb = getManagementDb(),
    issueToken = createTursoDatabaseAuthToken,
    now = Date.now,
  }: {
    managementDb?: DbExecutor;
    issueToken?: (dbName: string) => Promise<TursoToken>;
    now?: () => number;
  } = {},
): Promise<{ dbAuthToken: string; tokenExpiresAt: number }> => {
  const result = await issueToken(dbName);
  const savedAt = now();
  const saved = await managementDb.execute({
    sql: `UPDATE company_databases
          SET db_auth_token_sealed = ?,
              token_expires_at = ?,
              token_rotation_last_attempt_at = ?,
              updated_at = ?
          WHERE db_name = ?`,
    args: [
      sealCompanyDbToken(result.token),
      result.expiresAt,
      savedAt,
      savedAt,
      dbName,
    ],
  });
  if (saved.rowsAffected !== 1) {
    throw new ApiError(
      409,
      '会社DBの割当が変更されています。次回のメンテナンスで再試行します',
      'company_database_mapping_changed',
    );
  }
  return { dbAuthToken: result.token, tokenExpiresAt: result.expiresAt };
};

export const deleteTursoDatabase = async (
  dbName: unknown,
): Promise<{ dbName: string; notFound: boolean }> => {
  const name = assertValidTursoDatabaseName(dbName);
  const { organizationSlug } = assertTursoPlatformConfigured();
  const payload = await tursoRequest(
    `/v1/organizations/${encodeURIComponent(organizationSlug)}/databases/${encodeURIComponent(name)}`,
    { method: 'DELETE', allowNotFound: true },
  );
  const record = toUnknownRecord(payload);
  return { dbName: name, notFound: Boolean(record.notFound) };
};

export const provisionCompanyDatabase = async (
  dbName: string,
): Promise<{
  dbName: string;
  dbUrl: string;
  dbAuthToken: string;
  tokenExpiresAt: number;
}> => {
  let database: TursoDatabase | null = null;
  try {
    database = await createTursoDatabase(dbName);
    const authToken = await createTursoDatabaseAuthToken(database.name);
    return {
      dbName: database.name,
      dbUrl: database.dbUrl,
      dbAuthToken: authToken.token,
      tokenExpiresAt: authToken.expiresAt,
    };
  } catch (error) {
    const createdDbName =
      database?.name ||
      (error instanceof TursoProvisionError ? error.createdDbName : '');
    if (createdDbName) {
      throw new TursoProvisionError(
        error instanceof Error
          ? error.message
          : 'Turso DBの作成後処理に失敗しました',
        {
          status: error instanceof ApiError ? error.status : 502,
          code:
            error instanceof ApiError ? error.code : 'turso_provision_failed',
          originalError: error,
          requestedDbName: dbName,
          createdDbName,
          outcomeUnknown:
            error instanceof TursoProvisionError && error.outcomeUnknown,
        },
      );
    }
    throw error;
  }
};
