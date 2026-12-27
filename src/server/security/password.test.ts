/** @jest-environment node */

import { Buffer } from 'node:buffer';
import { scrypt as nodeScrypt } from 'node:crypto';
import { derivePurposeText } from './keyring';
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  hashPassword,
  isLegacyPasswordHash,
  verifyPassword,
} from './password';

jest.setTimeout(60_000);

const LEGACY_OPTIONS = {
  N: 131072,
  r: 8,
  p: 1,
  maxmem: 256 * 1024 * 1024,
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
const TEST_SECRET = 'step-8-password-secret-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const VALID_PASSWORD = 'correct horse battery staple';

const restoreEnv = (name: keyof typeof ORIGINAL_ENV): void => {
  const value = ORIGINAL_ENV[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};

const createLegacyPasswordHash = async (
  password: string,
  version = 'v2',
): Promise<string> => {
  const salt = Buffer.alloc(16, 7).toString('base64url');
  const pepper = derivePurposeText('admin-password-pepper', version);
  const derived = await legacyScrypt(
    `${password}:${pepper}`,
    salt,
    32,
    LEGACY_OPTIONS,
  );
  return `v2:scrypt:${version}:${LEGACY_OPTIONS.N}:${LEGACY_OPTIONS.r}:${LEGACY_OPTIONS.p}:${salt}.${derived.toString('base64url')}`;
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

describe('Admin password KDF migration', () => {
  test('new password hashes use Argon2id and verify correctly', async () => {
    const storedHash = await hashPassword(VALID_PASSWORD);
    const correctResult = await verifyPassword(VALID_PASSWORD, storedHash);
    const wrongResult = await verifyPassword(
      'wrong password value',
      storedHash,
    );

    expect(storedHash).toMatch(/^v3\$argon2id\$v2\$\$argon2id\$/u);
    expect(isLegacyPasswordHash(storedHash)).toBe(false);
    expect(correctResult).toBe(true);
    expect(wrongResult).toBe(false);
  });

  test('Argon2id hashes retain the key version needed for pepper rotation', async () => {
    const storedHash = await hashPassword(VALID_PASSWORD);

    process.env.APP_SECRET =
      'step-8-password-secret-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    process.env.APP_SECRET_VERSION = 'v3';
    process.env.APP_SECRET_PREVIOUS_JSON = JSON.stringify({
      v2: TEST_SECRET,
    });

    expect(await verifyPassword(VALID_PASSWORD, storedHash)).toBe(true);
    expect(isLegacyPasswordHash(storedHash)).toBe(true);
  });

  test('legacy v2 scrypt password hashes remain verifiable', async () => {
    const storedHash = await createLegacyPasswordHash(VALID_PASSWORD);
    const correctResult = await verifyPassword(VALID_PASSWORD, storedHash);
    const wrongResult = await verifyPassword(
      'wrong password value',
      storedHash,
    );

    expect(isLegacyPasswordHash(storedHash)).toBe(true);
    expect(correctResult).toBe(true);
    expect(wrongResult).toBe(false);
  });

  test('malformed hashes fail closed', async () => {
    const malformedArgonResult = await verifyPassword(
      VALID_PASSWORD,
      'v3$argon2id$v2$$argon2id$not-a-valid-phc-string',
    );
    const unknownResult = await verifyPassword(VALID_PASSWORD, 'not-a-hash');

    expect(malformedArgonResult).toBe(false);
    expect(unknownResult).toBe(false);
  });

  test('password length rules remain unchanged', async () => {
    const tooShort = hashPassword('x'.repeat(ADMIN_PASSWORD_MIN_LENGTH - 1));
    const tooLong = hashPassword('x'.repeat(ADMIN_PASSWORD_MAX_LENGTH + 1));

    await expect(tooShort).rejects.toThrow(
      `Admin password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`,
    );
    await expect(tooLong).rejects.toThrow(
      `Admin password must be at most ${ADMIN_PASSWORD_MAX_LENGTH} characters.`,
    );
  });
});
