/** @jest-environment node */

import { ApiError } from './http';
import { createApiRoute } from './nextRouteAdapter';
import { isUnknownRecord, toUnknownRecord } from '../utils/unknownRecord';

const jsonOf = async (response: Response) =>
  toUnknownRecord(await response.json());

describe('createApiRoute transport contract', () => {
  test('maps request query, path params, headers and JSON body to the API handler', async () => {
    let captured: unknown = null;
    const route = createApiRoute(async (req, res) => {
      captured = req;
      res.setHeader('X-Test', 'ok');
      res.status(201).json({ ok: true });
    });

    const response = await route(
      new Request('http://example.test/api/items?tag=a&tag=b', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-custom': 'value',
        },
        body: JSON.stringify({ name: 'item' }),
      }),
      { params: Promise.resolve({ itemId: 'item-1' }) },
    );

    expect(response.status).toBe(201);
    expect(response.headers.get('x-test')).toBe('ok');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await jsonOf(response)).toEqual({ ok: true });
    expect(captured).toMatchObject({
      method: 'POST',
      query: { tag: ['a', 'b'], itemId: 'item-1' },
      body: { name: 'item' },
    });
    if (!isUnknownRecord(captured) || !isUnknownRecord(captured.headers)) {
      throw new Error('captured request headers were not available');
    }
    expect(captured.headers['x-custom']).toBe('value');
  });

  test('preserves multiple Set-Cookie values', async () => {
    const route = createApiRoute(async (_req, res) => {
      res.setHeader('Set-Cookie', ['a=1; Path=/', 'b=2; Path=/']);
      res.json({ ok: true });
    });

    const response = await route(new Request('http://example.test/api/test'));
    const setCookie = response.headers.get('set-cookie') || '';

    expect(setCookie).toContain('a=1');
    expect(setCookie).toContain('b=2');
  });

  test('returns 400 invalid_json before the handler for malformed JSON', async () => {
    const handler = jest.fn();
    const route = createApiRoute(handler);

    const response = await route(
      new Request('http://example.test/api/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not-json',
      }),
    );

    expect(handler).not.toHaveBeenCalled();
    expect(response.status).toBe(400);
    expect(await jsonOf(response)).toEqual({
      ok: false,
      error: 'Invalid JSON body',
      code: 'invalid_json',
    });
  });

  test('returns 413 before the handler for oversized request bodies', async () => {
    const handler = jest.fn();
    const route = createApiRoute(handler);
    const body = 'x'.repeat(64 * 1024 + 1);

    const response = await route(
      new Request('http://example.test/api/test', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body,
      }),
    );

    expect(handler).not.toHaveBeenCalled();
    expect(response.status).toBe(413);
    expect(await jsonOf(response)).toEqual({
      ok: false,
      error: 'Request body is too large',
      code: 'payload_too_large',
    });
  });

  test.each([
    [401, 'Authentication required', 'auth_required'],
    [403, 'Forbidden action', 'forbidden'],
    [404, 'Missing resource', 'not_found'],
    [409, 'Conflict state', 'conflict_state'],
    [429, 'Too many requests', 'rate_limited'],
  ])(
    'preserves explicit ApiError %s status/message/code',
    async (status, message, code) => {
      const route = createApiRoute(async () => {
        throw new ApiError(status, message, code);
      });

      const response = await route(new Request('http://example.test/api/test'));

      expect(response.status).toBe(status);
      expect(await jsonOf(response)).toEqual({
        ok: false,
        error: message,
        code,
      });
    },
  );

  test('returns 500 when a handler completes without a JSON response', async () => {
    const route = createApiRoute(async () => {});

    const response = await route(new Request('http://example.test/api/test'));

    expect(response.status).toBe(500);
    expect(await jsonOf(response)).toEqual({
      ok: false,
      error: 'Internal Server Error',
      code: 'internal_server_error',
    });
  });

  test('does not trust status-like unexpected errors or leak production messages', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    Object.defineProperty(process.env, 'NODE_ENV', {
      configurable: true,
      value: 'production',
    });
    try {
      const route = createApiRoute(async () => {
        throw Object.assign(
          new Error('database secret: should never reach client'),
          { status: 503, code: 'provider_failure' },
        );
      });

      const response = await route(new Request('http://example.test/api/test'));

      expect(response.status).toBe(500);
      expect(await jsonOf(response)).toEqual({
        ok: false,
        error: 'Internal Server Error',
        code: 'internal_server_error',
      });
    } finally {
      Object.defineProperty(process.env, 'NODE_ENV', {
        configurable: true,
        value: previousNodeEnv,
      });
    }
  });
});

describe('TNA-T002 request size boundary', () => {
  test.each([65_535, 65_536])('accepts a %i-byte payload', async (size) => {
    const handler = jest.fn(async (req, res) => {
      res.status(200).json({ ok: true, length: String(req.body).length });
    });
    const route = createApiRoute(handler);
    const response = await route(
      new Request('http://example.test/api/test', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: 'x'.repeat(size),
      }),
    );
    expect(response.status).toBe(200);
    expect(await jsonOf(response)).toEqual({ ok: true, length: size });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  test('rejects an oversized body from Content-Length before executing a handler', async () => {
    const handler = jest.fn();
    const route = createApiRoute(handler);
    const response = await route(
      new Request('http://example.test/api/test', {
        method: 'POST',
        headers: { 'content-type': 'text/plain', 'content-length': '65537' },
        body: 'small',
      }),
    );
    expect(response.status).toBe(413);
    expect(await jsonOf(response)).toMatchObject({
      ok: false,
      code: 'payload_too_large',
    });
    expect(handler).not.toHaveBeenCalled();
  });

  test('counts UTF-8 bytes rather than characters without a Content-Length header', async () => {
    const route = createApiRoute(async (_req, res) => {
      res.json({ ok: true });
    });
    const response = await route(
      new Request('http://example.test/api/test', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: 'あ'.repeat(21_846),
      }),
    );
    expect(response.status).toBe(413);
    expect(await jsonOf(response)).toMatchObject({ code: 'payload_too_large' });
  });
});
