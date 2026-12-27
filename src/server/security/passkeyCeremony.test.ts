/** @jest-environment node */

import { parseCookies } from '../cookies';
import type { ApiRequest } from '../http';
import {
  readPasskeyChallenge,
  readPasskeyConfiguration,
} from './passkeyChallenge';
import {
  beginPasskeyAuthentication,
  requirePasskeyOrigin,
} from './passkeyCeremony';

const originalEnv = {
  APP_SECRET: process.env.APP_SECRET,
  APP_SECRET_VERSION: process.env.APP_SECRET_VERSION,
  PASSKEY_ORIGIN: process.env.PASSKEY_ORIGIN,
};
const origin = 'https://attendance.example.test';

beforeEach(() => {
  process.env.APP_SECRET = 'passkey-test-only-secret-'.repeat(3);
  process.env.APP_SECRET_VERSION = 'v2';
  process.env.PASSKEY_ORIGIN = origin;
});

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const request = (requestOrigin?: string): ApiRequest => ({
  method: 'POST',
  headers: { origin: requestOrigin },
  query: {},
  body: {},
});

test('login options require user verification and a matching sealed challenge', async () => {
  const result = await beginPasskeyAuthentication(request(origin));
  expect(result.options.rpId).toBe('attendance.example.test');
  expect(result.options.userVerification).toBe('required');
  expect(result.options.allowCredentials ?? []).toHaveLength(0);
  expect(result.cookie).toContain('HttpOnly');
  expect(result.cookie).toContain('SameSite=Strict');
  const cookies = parseCookies({
    headers: { cookie: result.cookie.split(';')[0] },
  });
  const config = readPasskeyConfiguration();
  if (!config) throw new Error('Missing test configuration');
  expect(
    readPasskeyChallenge(
      cookies.tna_passkey_challenge,
      config,
      'authentication',
    ).challenge,
  ).toBe(result.options.challenge);
});

test('rejects cross-origin requests and disabled passkey authentication', async () => {
  await expect(
    beginPasskeyAuthentication(request('https://other.example.test')),
  ).rejects.toMatchObject({ code: 'passkey_origin_invalid' });
  delete process.env.PASSKEY_ORIGIN;
  expect(() => requirePasskeyOrigin(request(origin))).toThrow();
});
