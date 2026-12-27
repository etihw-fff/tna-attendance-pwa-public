/** @jest-environment node */

import {
  CURRENT_KEY_VERSION,
  derivePurposeText,
  readAvailableKeyVersions,
} from './keyring';

const ORIGINAL_ENV = {
  APP_SECRET: process.env.APP_SECRET,
  APP_SECRET_VERSION: process.env.APP_SECRET_VERSION,
  APP_SECRET_PREVIOUS_JSON: process.env.APP_SECRET_PREVIOUS_JSON,
};
const VERSION_ERROR =
  'APP_SECRET_VERSION must contain only letters, numbers, underscores, and hyphens.';
const CONFIG_ERROR =
  'APP_SECRET_PREVIOUS_JSON must be a JSON object mapping versions to non-empty previous secrets.';

const restoreEnv = (name: keyof typeof ORIGINAL_ENV): void => {
  const value = ORIGINAL_ENV[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};

afterAll(() => {
  restoreEnv('APP_SECRET');
  restoreEnv('APP_SECRET_VERSION');
  restoreEnv('APP_SECRET_PREVIOUS_JSON');
});

describe('application secret key versions', () => {
  beforeEach(() => {
    process.env.APP_SECRET = 'current-secret-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    process.env.APP_SECRET_VERSION = 'v2';
    process.env.APP_SECRET_PREVIOUS_JSON = '';
  });

  test('normalizes surrounding whitespace on the current key version', () => {
    process.env.APP_SECRET_VERSION = '  v3  ';

    expect(CURRENT_KEY_VERSION()).toBe('v3');
  });

  test.each(['v3.1', 'v3$1', 'v3/1'])(
    'rejects a current key version that is unsafe for persisted envelopes: %s',
    (version) => {
      process.env.APP_SECRET_VERSION = version;

      expect(() => CURRENT_KEY_VERSION()).toThrow(VERSION_ERROR);
    },
  );

  test('reads a valid previous key version', () => {
    process.env.APP_SECRET_PREVIOUS_JSON = JSON.stringify({
      v1: ' old-secret-value ',
    });

    expect(readAvailableKeyVersions()).toEqual(['v2', 'v1']);
    expect(() => derivePurposeText('test-purpose', 'v1')).not.toThrow();
  });

  test('preserves historical previous-version keys that current writes no longer allow', () => {
    process.env.APP_SECRET_PREVIOUS_JSON = JSON.stringify({
      'v1.1': 'old-secret-value',
    });

    expect(readAvailableKeyVersions()).toEqual(['v2', 'v1.1']);
    expect(() => derivePurposeText('test-purpose', 'v1.1')).not.toThrow();
  });

  test.each(['[]', 'null', '"invalid"', '123'])(
    'rejects valid JSON with an invalid top-level shape: %s',
    (value) => {
      process.env.APP_SECRET_PREVIOUS_JSON = value;

      expect(() => derivePurposeText('test-purpose', 'v1')).toThrow(
        CONFIG_ERROR,
      );
    },
  );

  test.each([
    JSON.stringify({ v1: {} }),
    JSON.stringify({ v1: [] }),
    JSON.stringify({ v1: 123 }),
    JSON.stringify({ v1: '' }),
  ])('rejects invalid previous key-version maps: %s', (value) => {
    process.env.APP_SECRET_PREVIOUS_JSON = value;

    expect(() => derivePurposeText('test-purpose', 'v1')).toThrow(CONFIG_ERROR);
  });

  test('rejects malformed JSON with the same configuration error', () => {
    process.env.APP_SECRET_PREVIOUS_JSON = '{';

    expect(() => derivePurposeText('test-purpose', 'v1')).toThrow(CONFIG_ERROR);
  });
});
