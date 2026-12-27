/** @jest-environment node */

import { Buffer } from 'node:buffer';
import { scrypt as nodeScrypt } from 'node:crypto';
import { derivePurposeText } from './keyring';
import { hashPin, isLegacyPinHash, isValidPin, verifyPin } from './pin';

jest.setTimeout(60_000);

const LEGACY_OPTIONS = {
  N: 32768,
  r: 8,
  p: 3,
  maxmem: 160 * 1024 * 1024,
};
const legacyScrypt = (
  password: string,
  salt: string,
  keyLength: number,
  options: typeof LEGACY_OPTIONS,
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    nodeScrypt(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
const ORIGINAL_ENV = {
  APP_SECRET: process.env.APP_SECRET,
  APP_SECRET_VERSION: process.env.APP_SECRET_VERSION,
  APP_SECRET_PREVIOUS_JSON: process.env.APP_SECRET_PREVIOUS_JSON,
};
const TEST_SECRET = 'step-8-pin-secret-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const restoreEnv = (name: keyof typeof ORIGINAL_ENV): void => {
  const value = ORIGINAL_ENV[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};

const createLegacyPinHash = async (
  pin: string,
  version = 'v2',
): Promise<string> => {
  const salt = Buffer.alloc(16, 11).toString('base64url');
  const pepper = derivePurposeText('pin-pepper', version);
  const derived = await legacyScrypt(
    `${pin}:${pepper}`,
    salt,
    32,
    LEGACY_OPTIONS,
  );
  return `v2$scrypt$${version}$${LEGACY_OPTIONS.N}$${LEGACY_OPTIONS.r}$${LEGACY_OPTIONS.p}$${salt}.${derived.toString('base64url')}`;
};

beforeEach(() => {
  process.env.APP_SECRET = TEST_SECRET;
  process.env.APP_SECRET_VERSION = 'v2';
  process.env.APP_SECRET_PREVIOUS_JSON = '';
});

afterAll(() => {
  restoreEnv('APP_SECRET');
  restoreEnv('APP_SECRET_VERSION');
  restoreEnv('APP_SECRET_PREVIOUS_JSON');
});

describe('PIN KDF migration', () => {
  test('new PIN hashes use Argon2id and verify correctly', async () => {
    const storedHash = await hashPin('1234');

    expect(storedHash).toMatch(/^v3\$argon2id\$v2\$\$argon2id\$/u);
    expect(isLegacyPinHash(storedHash)).toBe(false);
    await expect(verifyPin('1234', storedHash)).resolves.toBe(true);
    await expect(verifyPin('4321', storedHash)).resolves.toBe(false);
  });

  test('Argon2id PIN hashes with an old key version remain verifiable and require upgrade', async () => {
    const storedHash = await hashPin('1234');

    process.env.APP_SECRET =
      'step-8-pin-secret-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    process.env.APP_SECRET_VERSION = 'v3';
    process.env.APP_SECRET_PREVIOUS_JSON = JSON.stringify({
      v2: TEST_SECRET,
    });

    await expect(verifyPin('1234', storedHash)).resolves.toBe(true);
    expect(isLegacyPinHash(storedHash)).toBe(true);
  });

  test('legacy v2 scrypt PIN hashes remain verifiable', async () => {
    const storedHash = await createLegacyPinHash('2468');

    expect(isLegacyPinHash(storedHash)).toBe(true);
    await expect(verifyPin('2468', storedHash)).resolves.toBe(true);
    await expect(verifyPin('1357', storedHash)).resolves.toBe(false);
  });

  test('malformed hashes and invalid PINs fail closed', async () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin(1234)).toBe(false);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('１２３４')).toBe(false);

    await expect(
      verifyPin('1234', 'v3$argon2id$v2$$argon2id$not-a-valid-phc-string'),
    ).resolves.toBe(false);
    await expect(verifyPin('1234', 'not-a-hash')).resolves.toBe(false);
    await expect(verifyPin('123', 'not-a-hash')).resolves.toBe(false);
    await expect(hashPin('123')).rejects.toThrow('PIN must be 4 digits');
  });
});
