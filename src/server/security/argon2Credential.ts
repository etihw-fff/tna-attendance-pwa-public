import * as argon2 from 'argon2';

const STORAGE_VERSION = 'v3';
const ALGORITHM = 'argon2id';
const STORAGE_PREFIX = `${STORAGE_VERSION}$${ALGORITHM}$`;

type ParsedArgon2CredentialHash = {
  keyVersion: string;
  phc: string;
};

export const parseArgon2CredentialHash = (
  storedHash: string,
): ParsedArgon2CredentialHash | null => {
  const match = /^v3\$argon2id\$([^$]+)\$(\$argon2id\$.*)$/u.exec(
    storedHash.trim(),
  );
  if (!match) return null;
  const [, keyVersion, phc] = match;
  if (!keyVersion || !phc) return null;
  return { keyVersion, phc };
};

export const hashArgon2Credential = async (
  value: string,
  keyVersion: string,
): Promise<string> => {
  const version = keyVersion.trim();
  if (!version || version.includes('$')) {
    throw new Error('Credential key version is invalid.');
  }
  const phc = await argon2.hash(value, { type: argon2.argon2id });
  if (!phc.startsWith('$argon2id$')) {
    throw new Error('Argon2id returned an unexpected hash format.');
  }
  return `${STORAGE_PREFIX}${version}$${phc}`;
};

export const verifyArgon2Credential = async (
  value: string,
  phc: string,
): Promise<boolean> => {
  try {
    return await argon2.verify(phc, value);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'argon2_credential_verify_failed',
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return false;
  }
};
