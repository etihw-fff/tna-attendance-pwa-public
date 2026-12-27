import { Buffer } from 'node:buffer';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readRequestTextWithLimit } from '../bodyLimit';
import { ApiError } from '../http';
import { getRequiredEnv } from '../env';

const TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000;
const REQUEST_ID_MAX_LENGTH = 128;
export type VerifiedInternalRequest = {
  requestId: string;
  method: string;
  path: string;
  rawBody: string;
  requestHash: string;
  body: unknown;
};
const getHeader = (request: Request, name: string): string =>
  request.headers.get(name) || '';
const unauthorized = (): ApiError =>
  new ApiError(401, '内部APIの認証に失敗しました', 'internal_api_unauthorized');
const timingSafeStringEqual = (left: string, right: string): boolean => {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
};
const assertTimestamp = (timestampText: string): string => {
  if (!timestampText || !/^[0-9]+$/.test(timestampText)) throw unauthorized();
  const timestamp = Number(timestampText);
  if (!Number.isSafeInteger(timestamp)) throw unauthorized();
  if (Math.abs(Date.now() - timestamp) > TIMESTAMP_TOLERANCE_MS)
    throw new ApiError(
      401,
      '内部APIのtimestampが許可範囲外です',
      'invalid_timestamp',
    );
  return timestampText;
};
const getRequestPath = (request: Request): string => {
  const url = new URL(request.url);
  return `${url.pathname}${url.search}`;
};
type SignaturePayload = {
  method: string;
  path: string;
  requestId: string;
  timestamp: string;
  rawBody: string;
};
const buildCanonicalSignaturePayload = ({
  method,
  path,
  requestId,
  timestamp,
  rawBody,
}: SignaturePayload): string =>
  [method.toUpperCase(), path, requestId, timestamp, rawBody].join('\n');
const assertSignature = ({
  request,
  requestId,
  timestamp,
  rawBody,
  method,
  path,
}: SignaturePayload & { request: Request }): void => {
  const secret = getRequiredEnv('INTERNAL_API_HMAC_SECRET');
  const match = getHeader(request, 'x-signature').match(/^v1=([a-f0-9]{64})$/i);
  if (!match)
    throw new ApiError(401, '内部API署名が不正です', 'invalid_signature');
  const expected = createHmac('sha256', secret)
    .update(
      buildCanonicalSignaturePayload({
        method,
        path,
        requestId,
        timestamp,
        rawBody,
      }),
    )
    .digest('hex');
  if (!timingSafeStringEqual(match[1].toLowerCase(), expected))
    throw new ApiError(401, '内部API署名が不正です', 'invalid_signature');
};
export const readVerifiedInternalRequest = async (
  request: Request,
): Promise<VerifiedInternalRequest> => {
  const method = request.method.toUpperCase();
  const path = getRequestPath(request);
  const requestId = getHeader(request, 'x-request-id').trim();
  if (!requestId)
    throw new ApiError(400, 'X-Request-Idが必要です', 'request_id_required');
  if (
    requestId.length > REQUEST_ID_MAX_LENGTH ||
    !/^[A-Za-z0-9._:-]+$/u.test(requestId)
  )
    throw new ApiError(400, 'X-Request-Idが不正です', 'invalid_request_id');
  const timestamp = assertTimestamp(getHeader(request, 'x-timestamp').trim());
  const rawBody = await readRequestTextWithLimit(request);
  assertSignature({ request, requestId, timestamp, rawBody, method, path });
  let body: unknown = {};
  try {
    body = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    throw new ApiError(400, 'Invalid JSON body', 'invalid_json');
  }
  return {
    requestId,
    method,
    path,
    rawBody,
    requestHash: createHash('sha256')
      .update(`request-body:${rawBody}`)
      .digest('hex'),
    body,
  };
};
