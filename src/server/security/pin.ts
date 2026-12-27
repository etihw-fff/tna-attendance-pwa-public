import {
  hashArgon2Credential,
  parseArgon2CredentialHash,
  verifyArgon2Credential,
} from './argon2Credential';
import { CURRENT_KEY_VERSION, derivePurposeText } from './keyring';
import { verifyLegacyScryptHash } from './legacyScrypt';
import { PIN_LENGTH, isValidPinText } from '../../utils/pinContract';

const KEY_LENGTH = 32;
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 3, maxmem: 160 * 1024 * 1024 };
const SALT_LENGTH = 22;
const HASH_LENGTH = 43;

type ParsedLegacyPinHash = {
  version: string;
  N: number;
  r: number;
  p: number;
  salt: string;
  hash: string;
};

export const isValidPin = isValidPinText;
const pinWithPepper = (pin: string, version: string): string =>
  `${pin}:${derivePurposeText('pin-pepper', version)}`;

const parseLegacyStoredHash = (
  storedHash: string,
): ParsedLegacyPinHash | null => {
  const parts = storedHash.split('$');
  if (parts.length !== 7 || parts[0] !== 'v2' || parts[1] !== 'scrypt')
    return null;
  const [, , version, n, r, p, payload] = parts;
  const [salt, hash] = String(payload || '').split('.');
  if (!version || !salt || !hash) return null;
  const parsed = {
    version,
    N: Number(n),
    r: Number(r),
    p: Number(p),
    salt,
    hash,
  };
  if (
    parsed.N !== SCRYPT_OPTIONS.N ||
    parsed.r !== SCRYPT_OPTIONS.r ||
    parsed.p !== SCRYPT_OPTIONS.p
  )
    return null;
  if (salt.length !== SALT_LENGTH || hash.length !== HASH_LENGTH) return null;
  if (!/^[A-Za-z0-9_-]+$/u.test(salt) || !/^[A-Za-z0-9_-]+$/u.test(hash))
    return null;
  return parsed;
};

export const isLegacyPinHash = (storedHash: string): boolean => {
  const argon2Hash = parseArgon2CredentialHash(storedHash);
  if (argon2Hash) return argon2Hash.keyVersion !== CURRENT_KEY_VERSION();
  return parseLegacyStoredHash(storedHash) !== null;
};

export const hashPin = async (pin: string): Promise<string> => {
  if (!isValidPin(pin)) throw new Error(`PIN must be ${PIN_LENGTH} digits`);
  const version = CURRENT_KEY_VERSION();
  return hashArgon2Credential(pinWithPepper(pin, version), version);
};

export const verifyPin = async (
  pin: string,
  storedHash: string,
): Promise<boolean> => {
  if (!isValidPin(pin) || !storedHash) return false;

  const argon2Hash = parseArgon2CredentialHash(storedHash);
  if (argon2Hash) {
    return verifyArgon2Credential(
      pinWithPepper(pin, argon2Hash.keyVersion),
      argon2Hash.phc,
    );
  }

  const parsed = parseLegacyStoredHash(storedHash);
  if (!parsed) return false;
  return verifyLegacyScryptHash({
    secret: pinWithPepper(pin, parsed.version),
    salt: parsed.salt,
    encodedHash: parsed.hash,
    keyLength: KEY_LENGTH,
    options: SCRYPT_OPTIONS,
  });
};

let dummyPinHashPromise: Promise<string> | null = null;
export const verifyPinWithDummyHash = async (pin: string): Promise<boolean> => {
  if (!isValidPin(pin)) return false;
  if (!dummyPinHashPromise) dummyPinHashPromise = hashPin('0000');
  return verifyPin(pin, await dummyPinHashPromise);
};
