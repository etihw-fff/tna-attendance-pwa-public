import { ApiError, getPublicUnexpectedErrorMessage } from '../http';
export const internalJson = (
  payload: unknown,
  { status = 200 }: { status?: number } = {},
): Response =>
  Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });
export const internalError = (error: unknown): Response => {
  if (error instanceof ApiError)
    return internalJson(
      { ok: false, code: error.code, error: error.message },
      { status: error.status },
    );
  const message = getPublicUnexpectedErrorMessage(error);
  return internalJson(
    { ok: false, code: 'internal_server_error', error: message },
    { status: 500 },
  );
};
