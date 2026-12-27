import { Buffer } from 'node:buffer';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { CURRENT_KEY_VERSION, derivePurposeKey } from './keyring';

const sealSecret = (plainText: string, purpose: string): string => {
  if (!plainText) return '';
  const version = CURRENT_KEY_VERSION();
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    'aes-256-gcm',
    derivePurposeKey(`seal:${purpose}`, version),
    iv,
  );
  const encrypted = Buffer.concat([
    cipher.update(plainText, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${version}.${encodeURIComponent(purpose)}.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
};

const openSecret = (sealedText: unknown, purpose: string): string => {
  if (!sealedText) return '';
  const [version, encodedPurpose, iv, tag, encrypted] =
    String(sealedText).split('.');
  if (!version || !encodedPurpose || !iv || !tag || !encrypted)
    throw new Error('Invalid sealed secret envelope');
  let storedPurpose = '';
  try {
    storedPurpose = decodeURIComponent(encodedPurpose);
  } catch {
    throw new Error('Invalid sealed secret envelope');
  }
  if (storedPurpose !== purpose)
    throw new Error('Sealed secret purpose mismatch');
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      derivePurposeKey(`seal:${purpose}`, version),
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new Error('Invalid sealed secret envelope');
  }
};

export const sealUserPin = (value: string): string =>
  sealSecret(value, 'user-pin');
export const openUserPin = (value: unknown): string =>
  openSecret(value, 'user-pin');
export const sealCompanyDbToken = (value: string): string =>
  sealSecret(value, 'company-db-token');
export const openCompanyDbToken = (value: string): string =>
  openSecret(value, 'company-db-token');
export const sealAdminMfaSecret = (value: string): string =>
  sealSecret(value, 'admin-mfa');
export const openAdminMfaSecret = (value: string): string =>
  openSecret(value, 'admin-mfa');

export const sealPasskeyChallenge = (value: string): string =>
  sealSecret(value, 'passkey-challenge');
export const openPasskeyChallenge = (value: string): string =>
  openSecret(value, 'passkey-challenge');
