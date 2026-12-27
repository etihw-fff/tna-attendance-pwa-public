/** @jest-environment node */

import {
  assertPasskeyRequestOrigin,
  createPasskeyChallenge,
  readPasskeyChallenge,
  readPasskeyConfiguration,
} from './passkeyChallenge';

const originalEnv = {
  APP_SECRET: process.env.APP_SECRET,
  APP_SECRET_VERSION: process.env.APP_SECRET_VERSION,
  PASSKEY_ORIGIN: process.env.PASSKEY_ORIGIN,
};

beforeEach(() => {
  process.env.APP_SECRET = 'passkey-test-only-secret-'.repeat(3);
  process.env.APP_SECRET_VERSION = 'v2';
  process.env.PASSKEY_ORIGIN = 'https://attendance.example.test';
});

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const config = {
  origin: 'https://attendance.example.test',
  rpID: 'attendance.example.test',
};

test('passkeys are disabled until an explicit origin is configured', () => {
  expect(readPasskeyConfiguration()).toEqual(config);
  delete process.env.PASSKEY_ORIGIN;
  expect(readPasskeyConfiguration()).toBeNull();
});

test.each([
  'http://attendance.example.test',
  'https://attendance.example.test/path',
  'https://user@attendance.example.test',
  'https://attendance.example.test?x=1',
])('rejects unsafe or non-origin configuration: %s', (origin) => {
  process.env.PASSKEY_ORIGIN = origin;
  expect(() => readPasskeyConfiguration()).toThrow();
});

test('rejects missing or cross-origin ceremony requests', () => {
  expect(() => assertPasskeyRequestOrigin(config, config.origin)).not.toThrow();
  expect(() => assertPasskeyRequestOrigin(config, undefined)).toThrow();
  expect(() =>
    assertPasskeyRequestOrigin(config, 'https://other.example.test'),
  ).toThrow();
});

test('creates unique challenges and verifies scope, origin and expiry', () => {
  const scope = { purpose: 'authentication' } as const;
  const first = createPasskeyChallenge(config, scope, 1000);
  const second = createPasskeyChallenge(config, scope, 1000);
  expect(first.challenge).not.toBe(second.challenge);
  expect(
    readPasskeyChallenge(first.envelope, config, scope.purpose, 1001),
  ).toMatchObject({ challenge: first.challenge, scope });
  expect(() =>
    readPasskeyChallenge(first.envelope, config, 'registration', 1001),
  ).toThrow();
  expect(() =>
    readPasskeyChallenge(
      first.envelope,
      { origin: 'https://other.example.test', rpID: 'other.example.test' },
      scope.purpose,
      1001,
    ),
  ).toThrow();
  expect(() =>
    readPasskeyChallenge(first.envelope, config, scope.purpose, 999),
  ).toThrow();
  expect(() =>
    readPasskeyChallenge(
      first.envelope,
      config,
      scope.purpose,
      first.expiresAt,
    ),
  ).toThrow();
});

test('registration is bound to session, account and grant', () => {
  const scope = {
    purpose: 'registration',
    sessionId: 'session-1',
    companyGenerationId: 'generation-1',
    actorType: 'user',
    actorId: 'user-1',
    grantHash: 'a'.repeat(64),
  } as const;
  const { envelope } = createPasskeyChallenge(config, scope, 1000);
  expect(
    readPasskeyChallenge(envelope, config, scope.purpose, 1001).scope,
  ).toEqual(scope);
  expect(() =>
    readPasskeyChallenge(envelope + '.extra', config, scope.purpose, 1001),
  ).toThrow();
  const parts = envelope.split('.');
  parts[4] = (parts[4][0] === 'A' ? 'B' : 'A') + parts[4].slice(1);
  expect(() =>
    readPasskeyChallenge(parts.join('.'), config, scope.purpose, 1001),
  ).toThrow();
});
