/** @jest-environment jsdom */

import {
  getNetworkActivitySnapshot,
  subscribeNetworkActivity,
} from '../../utils/networkActivity';
import { requestJson } from './core';

describe('requestJson error handling', () => {
  const originalFetchDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'fetch',
  );

  afterEach(() => {
    if (originalFetchDescriptor) {
      Object.defineProperty(globalThis, 'fetch', originalFetchDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'fetch');
    }
  });

  it('notifies the app when the server reports session_state_changed', async () => {
    const listener = jest.fn(
      (event: CustomEvent<{ message?: string }>) => event.detail.message,
    );
    window.addEventListener('tna-session-invalid', listener);
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: jest.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({
          ok: false,
          error:
            '会社情報またはログイン状態が変更されました。再ログインしてください',
          code: 'session_state_changed',
        }),
      })),
    });

    try {
      await expect(requestJson('/api/test')).rejects.toMatchObject({
        status: 401,
        code: 'session_state_changed',
      });
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.results[0]?.value).toBe(
        '会社情報またはログイン状態が変更されました。再ログインしてください',
      );
    } finally {
      window.removeEventListener('tna-session-invalid', listener);
    }
  });

  it('forwards keepalive to lifecycle-sensitive requests', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    }));
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: fetchMock,
    });

    await expect(
      requestJson('/api/test', {
        method: 'POST',
        body: { value: true },
        keepalive: true,
      }),
    ).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/test',
      expect.objectContaining({
        method: 'POST',
        keepalive: true,
        credentials: 'same-origin',
      }),
    );
  });

  it('does not mark keepalive requests as foreground network activity', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeNetworkActivity(listener);
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      })),
    });

    try {
      await expect(
        requestJson('/api/test', {
          method: 'POST',
          body: { value: true },
          keepalive: true,
        }),
      ).resolves.toEqual({ ok: true });

      expect(getNetworkActivitySnapshot()).toBe(0);
      expect(listener).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it('uses stable string fallbacks for malformed error fields', async () => {
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: jest.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          ok: false,
          error: { message: 'invalid' },
          code: { value: 'invalid_request' },
        }),
      })),
    });

    await expect(requestJson('/api/test')).rejects.toMatchObject({
      status: 400,
      code: 'api_error',
      message: '処理に失敗しました',
    });
  });
});
