import { readRequestTextWithLimit } from './bodyLimit';
import { ApiError, getPublicUnexpectedErrorMessage } from './http';
import type { ApiQueryValue, ApiRequest, ApiResponse } from './http';

export type NextRouteContext = {
  params?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
};

export type ApiHandler = (
  req: ApiRequest,
  res: ApiResponse,
) => void | Promise<void>;

const parseBody = async (request: Request): Promise<unknown> => {
  if (['GET', 'HEAD'].includes(request.method)) return undefined;
  const text = await readRequestTextWithLimit(request);
  if (!text) return {};
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(text);
    } catch {
      throw new ApiError(400, 'Invalid JSON body', 'invalid_json');
    }
  }
  return text;
};

const createQuery = async (
  request: Request,
  context: NextRouteContext,
): Promise<Record<string, ApiQueryValue>> => {
  const url = new URL(request.url);
  const query: Record<string, ApiQueryValue> = {};
  for (const [key, value] of url.searchParams.entries()) {
    const current = query[key];
    if (current === undefined) query[key] = value;
    else if (Array.isArray(current)) current.push(value);
    else query[key] = [current, value];
  }
  const params = context.params ? await context.params : {};
  for (const [key, value] of Object.entries(params)) {
    query[key] = value;
  }
  return query;
};

const createHeaders = (
  request: Request,
): Record<string, string | undefined> => {
  const headers: Record<string, string | undefined> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return headers;
};

const isExplicitApiError = (error: unknown): error is ApiError =>
  error instanceof ApiError &&
  Number.isInteger(error.status) &&
  error.status >= 400 &&
  error.status <= 599;

const normalizeAdapterError = (error: unknown) => {
  if (isExplicitApiError(error)) {
    return {
      status: error.status,
      payload: {
        ok: false,
        error: error.message,
        code: error.code,
      },
    };
  }

  return {
    status: 500,
    payload: {
      ok: false,
      error: getPublicUnexpectedErrorMessage(error),
      code: 'internal_server_error',
    },
  };
};

export const createApiRoute =
  (handler: ApiHandler) =>
  async (
    request: Request,
    context: NextRouteContext = {},
  ): Promise<Response> => {
    const responseHeaders = new Headers();
    let statusCode = 200;
    let payload: unknown = null;
    let hasPayload = false;

    try {
      const req: ApiRequest = {
        method: request.method,
        query: await createQuery(request, context),
        headers: createHeaders(request),
        body: await parseBody(request),
      };

      const res: ApiResponse = {
        setHeader(name, value) {
          if (name.toLowerCase() === 'set-cookie' && Array.isArray(value)) {
            value.forEach((item) => responseHeaders.append('Set-Cookie', item));
            return this;
          }
          responseHeaders.set(
            name,
            Array.isArray(value) ? value.join(', ') : String(value),
          );
          return this;
        },
        status(code) {
          statusCode = code;
          return this;
        },
        json(data) {
          payload = data;
          hasPayload = true;
          return this;
        },
      };

      await handler(req, res);
      if (!hasPayload) {
        throw new Error('API handler completed without a JSON response');
      }
    } catch (error: unknown) {
      const normalized = normalizeAdapterError(error);
      statusCode = normalized.status;
      payload = normalized.payload;
    }
    if (!responseHeaders.has('Cache-Control'))
      responseHeaders.set('Cache-Control', 'no-store');
    return Response.json(payload, {
      status: statusCode,
      headers: responseHeaders,
    });
  };
