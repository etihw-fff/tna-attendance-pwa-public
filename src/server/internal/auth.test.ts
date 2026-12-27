/** @jest-environment node */

import { createHmac } from 'node:crypto';
import { toUnknownRecord } from '../../utils/unknownRecord';
import { ApiError } from '../http';
import { readVerifiedInternalRequest } from './auth';
import { internalError } from './routeHelpers';

const secret = 'test-internal-hmac-key-for-jest';
const now = 1_700_000_000_000;

const signedRequest = (
  path = '/api/internal/companies?check=1',
  body = '{"companyId":"acme"}',
) => {
  const requestId = 'request-1';
  const timestamp = String(now);
  const signature = createHmac('sha256', secret)
    .update(['POST', path, requestId, timestamp, body].join('\n'))
    .digest('hex');
  return new Request(`http://example.test${path}`, {
    method: 'POST',
    headers: {
      'x-request-id': requestId,
      'x-timestamp': timestamp,
      'x-signature': `v1=${signature}`,
    },
    body,
  });
};

const setNodeEnv = (value: string | undefined): void => {
  Object.defineProperty(process.env, 'NODE_ENV', {
    configurable: true,
    value,
  });
};

describe('readVerifiedInternalRequest', () => {
  const originalSecret = process.env.INTERNAL_API_HMAC_SECRET;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.INTERNAL_API_HMAC_SECRET = secret;
    jest.spyOn(Date, 'now').mockReturnValue(now);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalSecret === undefined)
      delete process.env.INTERNAL_API_HMAC_SECRET;
    else process.env.INTERNAL_API_HMAC_SECRET = originalSecret;
    setNodeEnv(originalNodeEnv);
  });

  test('verifies the documented canonical signature', async () => {
    const verified = await readVerifiedInternalRequest(signedRequest());
    expect(verified).toMatchObject({
      requestId: 'request-1',
      method: 'POST',
      path: '/api/internal/companies?check=1',
      body: { companyId: 'acme' },
    });
  });

  test.each(['body', 'path', 'requestId', 'timestamp', 'signature'] as const)(
    'rejects requests when the signed %s is modified',
    async (field) => {
      const original = signedRequest();
      const headers = new Headers(original.headers);
      const path =
        field === 'path'
          ? '/api/internal/companies?check=2'
          : '/api/internal/companies?check=1';
      const body =
        field === 'body' ? '{"companyId":"other"}' : '{"companyId":"acme"}';
      if (field === 'requestId') headers.set('x-request-id', 'request-2');
      if (field === 'timestamp')
        headers.set('x-timestamp', String(now + 1_000));
      if (field === 'signature')
        headers.set('x-signature', `v1=${'0'.repeat(64)}`);

      const request = new Request(`http://example.test${path}`, {
        method: 'POST',
        headers,
        body,
      });
      await expect(readVerifiedInternalRequest(request)).rejects.toMatchObject({
        status: 401,
        code: 'invalid_signature',
      });
    },
  );

  test.each([
    ['', 'request_id_required'],
    ['invalid request id', 'invalid_request_id'],
  ])('rejects a malformed request ID before mutation', async (id, code) => {
    const original = signedRequest();
    const headers = new Headers(original.headers);
    headers.set('x-request-id', id);
    await expect(
      readVerifiedInternalRequest(
        new Request(original.url, {
          method: 'POST',
          headers,
          body: '{"companyId":"acme"}',
        }),
      ),
    ).rejects.toMatchObject({ status: 400, code });
  });

  test('rejects malformed JSON even when its HMAC signature is valid', async () => {
    const request = signedRequest('/api/internal/companies', '{not-json');
    await expect(readVerifiedInternalRequest(request)).rejects.toMatchObject({
      status: 400,
      code: 'invalid_json',
    });
  });

  test('rejects a stale timestamp', async () => {
    const request = signedRequest();
    jest.spyOn(Date, 'now').mockReturnValue(now + 5 * 60 * 1000 + 1);
    await expect(readVerifiedInternalRequest(request)).rejects.toMatchObject({
      status: 401,
      code: 'invalid_timestamp',
    });
  });

  test('maps missing server configuration to a sanitized server error', async () => {
    const request = signedRequest();
    delete process.env.INTERNAL_API_HMAC_SECRET;

    let error: unknown;
    try {
      await readVerifiedInternalRequest(request);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ApiError);

    setNodeEnv('production');
    const response = internalError(error);
    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(toUnknownRecord(await response.json())).toEqual({
      ok: false,
      code: 'internal_server_error',
      error: 'Internal Server Error',
    });
  });
});
