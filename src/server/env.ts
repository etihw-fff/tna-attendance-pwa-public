import { z } from 'zod';

const PLACEHOLDER_PATTERN =
  /(replace[-_ ]?with|changeme|change[-_ ]?me|example|^your[-_ ]|your[-_ ].*here|dummy|placeholder)/iu;
const SECRET_NAME_PATTERN = /(SECRET|TOKEN|PASSWORD|AUTH_TOKEN)$/u;

const envStringSchema = z.string();
const requiredEnvStringSchema = envStringSchema.min(1);

const productionSecretSchema = (name: string) =>
  envStringSchema.trim().superRefine((text, context) => {
    if (PLACEHOLDER_PATTERN.test(text)) {
      context.addIssue({
        code: 'custom',
        message: `${name} contains a known placeholder value.`,
      });
      return;
    }
    const minimum = name === 'APP_SECRET' ? 32 : 20;
    if (text.length < minimum) {
      context.addIssue({
        code: 'custom',
        message: `${name} is too short for production use.`,
      });
      return;
    }
    if (/^(.)\1+$/u.test(text)) {
      context.addIssue({
        code: 'custom',
        message: `${name} is obviously weak.`,
      });
    }
  });

const assertProductionSecret = (name: string, value: string): void => {
  if (process.env.NODE_ENV !== 'production') return;
  if (!SECRET_NAME_PATTERN.test(name)) return;
  const result = productionSecretSchema(name).safeParse(value);
  if (!result.success) {
    throw new Error(
      result.error.issues[0]?.message ||
        `${name} is invalid for production use.`,
    );
  }
};

export const getRequiredEnv = (name: string): string => {
  const result = requiredEnvStringSchema.safeParse(process.env[name]);
  if (!result.success) {
    throw new Error(
      `${name} is not set. Create .env.local from .env.local.example and set the required value.`,
    );
  }
  assertProductionSecret(name, result.data);
  return result.data;
};

export const getOptionalEnv = (name: string, fallback = ''): string => {
  const result = envStringSchema.optional().safeParse(process.env[name]);
  const value = result.success ? result.data : undefined;
  if (value === undefined || value === '') return fallback;
  assertProductionSecret(name, value);
  return value;
};
