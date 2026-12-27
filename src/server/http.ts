export type ApiQueryValue = string | string[] | undefined;

export type ApiRequest = {
  method: string;
  query: Record<string, ApiQueryValue>;
  headers: Record<string, string | undefined>;
  body: unknown;
};

export type ApiResponse = {
  setHeader(name: string, value: string | string[] | number): ApiResponse;
  status(code: number): ApiResponse;
  json(data: unknown): ApiResponse;
};

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'api_error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export const getPublicUnexpectedErrorMessage = (error: unknown): string =>
  process.env.NODE_ENV === 'development' && error instanceof Error
    ? error.message
    : 'Internal Server Error';

export const getQueryValue = (value: ApiQueryValue): string => {
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
};

export const hasOwn = (object: unknown, key: PropertyKey): boolean =>
  typeof object === 'object' &&
  object !== null &&
  Object.prototype.hasOwnProperty.call(object, key);

export const sendJson = (
  res: ApiResponse,
  status: number,
  payload: unknown,
): void => {
  res.status(status).json(payload);
};
