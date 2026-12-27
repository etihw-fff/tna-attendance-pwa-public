import { Buffer } from 'node:buffer';
import { scrypt as nodeScrypt, timingSafeEqual } from 'node:crypto';

export type LegacyScryptOptions = {
  N: number;
  r: number;
  p: number;
  maxmem: number;
};

const deriveLegacyScrypt = (
  secret: string,
  salt: string,
  keyLength: number,
  options: LegacyScryptOptions,
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    nodeScrypt(secret, salt, keyLength, options, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });

export const verifyLegacyScryptHash = async ({
  secret,
  salt,
  encodedHash,
  keyLength,
  options,
}: {
  secret: string;
  salt: string;
  encodedHash: string;
  keyLength: number;
  options: LegacyScryptOptions;
}): Promise<boolean> => {
  const expected = Buffer.from(encodedHash, 'base64url');
  const actual = await deriveLegacyScrypt(secret, salt, keyLength, options);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};
