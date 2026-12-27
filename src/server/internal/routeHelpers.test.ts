/** @jest-environment node */

import { ApiError } from '../http';
import { internalError } from './routeHelpers';

const jsonOf = async (response: Response) => response.json();

describe('internal route error transport', () => {
  test('preserves explicit API errors', async () => {
    const response = internalError(
      new ApiError(409, 'Conflict state', 'conflict_state'),
    );

    expect(response.status).toBe(409);
    expect(await jsonOf(response)).toEqual({
      ok: false,
      code: 'conflict_state',
      error: 'Conflict state',
    });
  });

  test('does not leak unexpected production error messages', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    Object.defineProperty(process.env, 'NODE_ENV', {
      configurable: true,
      value: 'production',
    });
    try {
      const response = internalError(
        new Error('database secret: should never reach client'),
      );

      expect(response.status).toBe(500);
      expect(await jsonOf(response)).toEqual({
        ok: false,
        code: 'internal_server_error',
        error: 'Internal Server Error',
      });
    } finally {
      Object.defineProperty(process.env, 'NODE_ENV', {
        configurable: true,
        value: previousNodeEnv,
      });
    }
  });
});
