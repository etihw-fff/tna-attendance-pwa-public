import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { getRequiredEnv, getOptionalEnv } from '../env';

const DEFAULT_KEY_VERSION = 'v2';
const keyVersionSchema = z.string().regex(/^[A-Za-z0-9_-]+$/u);
const previousSecretMapSchema = z.record(z.string(), z.string().min(1));
const CURRENT_KEY_VERSION_ERROR =
  'APP_SECRET_VERSION must contain only letters, numbers, underscores, and hyphens.';
const PREVIOUS_SECRET_MAP_ERROR =
  'APP_SECRET_PREVIOUS_JSON must be a JSON object mapping versions to non-empty previous secrets.';

export const CURRENT_KEY_VERSION = (): string => {
  const version =
    getOptionalEnv('APP_SECRET_VERSION', DEFAULT_KEY_VERSION).trim() ||
    DEFAULT_KEY_VERSION;
  const result = keyVersionSchema.safeParse(version);
  if (!result.success) throw new Error(CURRENT_KEY_VERSION_ERROR);
  return result.data;
};

const readPrevious = (): Record<string, string> => {
  const raw = getOptionalEnv('APP_SECRET_PREVIOUS_JSON', '').trim();
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = previousSecretMapSchema.safeParse(parsed);
    if (!result.success) throw new Error(PREVIOUS_SECRET_MAP_ERROR);
    return result.data;
  } catch {
    throw new Error(PREVIOUS_SECRET_MAP_ERROR);
  }
};

export const readAvailableKeyVersions = (): string[] => {
  const current = CURRENT_KEY_VERSION();
  return [
    current,
    ...Object.keys(readPrevious()).filter(
      (version) => version.trim() && version !== current,
    ),
  ];
};

const getSecretForVersion = (version: string): string => {
  if (version === CURRENT_KEY_VERSION()) return getRequiredEnv('APP_SECRET');
  const previous = readPrevious();
  return previous[version] || '';
};

export const derivePurposeKey = (
  purpose: string,
  version: string = CURRENT_KEY_VERSION(),
): Buffer => {
  const secret = getSecretForVersion(version);
  if (!secret)
    throw new Error(
      `No application secret is available for key version ${version}.`,
    );
  return createHmac('sha256', secret)
    .update(`tna:${version}:${purpose}`)
    .digest();
};

export const derivePurposeText = (
  purpose: string,
  version: string = CURRENT_KEY_VERSION(),
): string => derivePurposeKey(purpose, version).toString('base64url');
