import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
} from '../../utils/adminPasswordPolicy';
import {
  hashArgon2Credential,
  parseArgon2CredentialHash,
  verifyArgon2Credential,
} from './argon2Credential';
import { CURRENT_KEY_VERSION, derivePurposeText } from './keyring';
import { verifyLegacyScryptHash } from './legacyScrypt';

export { ADMIN_PASSWORD_MAX_LENGTH, ADMIN_PASSWORD_MIN_LENGTH };

const KEY_LENGTH = 32;
const SCRYPT_OPTIONS = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const SALT_LENGTH = 22;
const HASH_LENGTH = 43;

type ParsedLegacyPasswordHash = {
  version: string;
  n: number;
  r: number;
  p: number;
  salt: string;
  hash: string;
};

const passwordWithPepper = (password: string, version: string): string =>
  `${password}:${derivePurposeText('admin-password-pepper', version)}`;
const validatePasswordLength = (password: string): void => {
  const length = password.length;
  if (length < ADMIN_PASSWORD_MIN_LENGTH)
    throw new Error(
      `Admin password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`,
    );
  if (length > ADMIN_PASSWORD_MAX_LENGTH)
    throw new Error(
      `Admin password must be at most ${ADMIN_PASSWORD_MAX_LENGTH} characters.`,
    );
};

const parseLegacyStoredHash = (
  storedHash: string,
): ParsedLegacyPasswordHash | null => {
  const parts = storedHash.trim().split(':');
  if (parts.length !== 7 || parts[0] !== 'v2' || parts[1] !== 'scrypt')
    return null;
  const [, , version, n, r, p, payload] = parts;
  const [salt, hash] = payload.split('.');
  if (!version || !salt || !hash) return null;
  const parsed = {
    version,
    n: Number(n),
    r: Number(r),
    p: Number(p),
    salt,
    hash,
  };
  if (
    parsed.n !== SCRYPT_OPTIONS.N ||
    parsed.r !== SCRYPT_OPTIONS.r ||
    parsed.p !== SCRYPT_OPTIONS.p
  )
    return null;
  if (salt.length !== SALT_LENGTH || hash.length !== HASH_LENGTH) return null;
  if (!/^[A-Za-z0-9_-]+$/u.test(salt) || !/^[A-Za-z0-9_-]+$/u.test(hash))
    return null;
  return parsed;
};

export const isLegacyPasswordHash = (storedHash: string): boolean => {
  const argon2Hash = parseArgon2CredentialHash(storedHash);
  if (argon2Hash) return argon2Hash.keyVersion !== CURRENT_KEY_VERSION();
  return parseLegacyStoredHash(storedHash) !== null;
};

export const hashPassword = async (password: string): Promise<string> => {
  validatePasswordLength(password);
  const version = CURRENT_KEY_VERSION();
  return hashArgon2Credential(passwordWithPepper(password, version), version);
};

export const verifyPassword = async (
  password: string,
  storedHash: string,
): Promise<boolean> => {
  if (!password || password.length > ADMIN_PASSWORD_MAX_LENGTH || !storedHash)
    return false;

  const argon2Hash = parseArgon2CredentialHash(storedHash);
  if (argon2Hash) {
    return verifyArgon2Credential(
      passwordWithPepper(password, argon2Hash.keyVersion),
      argon2Hash.phc,
    );
  }

  const parsed = parseLegacyStoredHash(storedHash);
  if (!parsed) return false;
  return verifyLegacyScryptHash({
    secret: passwordWithPepper(password, parsed.version),
    salt: parsed.salt,
    encodedHash: parsed.hash,
    keyLength: KEY_LENGTH,
    options: SCRYPT_OPTIONS,
  });
};
