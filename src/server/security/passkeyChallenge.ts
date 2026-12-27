import { z } from 'zod';
import { ApiError } from '../http';
import { createOpaqueToken } from '../id';
import { getOptionalEnv } from '../env';
import { openPasskeyChallenge, sealPasskeyChallenge } from './seal';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const opaqueTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
const actorTypeSchema = z.enum(['user', 'host']);
const identifierSchema = z.string().min(1).max(200);
const sessionScope = {
  sessionId: identifierSchema,
  companyGenerationId: identifierSchema,
  actorType: actorTypeSchema,
  actorId: identifierSchema,
};
const scopeSchema = z.discriminatedUnion('purpose', [
  z.object({ purpose: z.literal('authentication') }).strict(),
  z
    .object({
      purpose: z.literal('registration'),
      ...sessionScope,
    })
    .strict(),
  z.object({ purpose: z.literal('confirmation'), ...sessionScope }).strict(),
]);
const challengeSchema = z
  .object({
    challenge: opaqueTokenSchema,
    origin: z.string(),
    issuedAt: z.number().int().nonnegative(),
    expiresAt: z.number().int().nonnegative(),
    scope: scopeSchema,
  })
  .strict();

type ChallengeScope = z.infer<typeof scopeSchema>;
type PasskeyConfiguration = { origin: string; rpID: string };

export const readPasskeyConfiguration = (): PasskeyConfiguration | null => {
  const configured = getOptionalEnv('PASSKEY_ORIGIN').trim();
  if (!configured) return null;
  const url = new URL(configured);
  const isLocalDevelopment =
    process.env.NODE_ENV !== 'production' &&
    url.protocol === 'http:' &&
    url.hostname === 'localhost';
  if (
    url.origin !== configured ||
    (url.protocol !== 'https:' && !isLocalDevelopment)
  ) {
    throw new Error('PASSKEY_ORIGIN must be an exact HTTPS origin.');
  }
  return { origin: url.origin, rpID: url.hostname };
};

export const assertPasskeyRequestOrigin = (
  config: PasskeyConfiguration,
  requestOrigin: string | undefined,
): void => {
  if (requestOrigin !== config.origin) {
    throw new ApiError(
      403,
      '認証元を確認できませんでした',
      'passkey_origin_invalid',
    );
  }
};

const invalidChallenge = () =>
  new ApiError(
    400,
    '認証の有効期限が切れました。もう一度お試しください',
    'passkey_challenge_invalid',
  );

export const createPasskeyChallenge = (
  config: PasskeyConfiguration,
  scope: ChallengeScope,
  now = Date.now(),
) => {
  const payload = challengeSchema.parse({
    challenge: createOpaqueToken(),
    origin: config.origin,
    issuedAt: now,
    expiresAt: now + CHALLENGE_TTL_MS,
    scope,
  });
  return {
    ...payload,
    envelope: sealPasskeyChallenge(JSON.stringify(payload)),
  };
};

export const readPasskeyChallenge = (
  envelope: string,
  config: PasskeyConfiguration,
  purpose: ChallengeScope['purpose'],
  now = Date.now(),
) => {
  // A sealed challenge is authenticated, not inherently single-use.
  // The caller must consume its identifier atomically with the credential
  // or session write after successful WebAuthn verification.
  if (!envelope || envelope.length > 4096 || envelope.split('.').length !== 5)
    throw invalidChallenge();
  try {
    const payload = challengeSchema.parse(
      JSON.parse(openPasskeyChallenge(envelope)),
    );
    if (
      payload.origin !== config.origin ||
      payload.scope.purpose !== purpose ||
      payload.issuedAt > now ||
      payload.expiresAt <= now ||
      payload.expiresAt - payload.issuedAt !== CHALLENGE_TTL_MS
    ) {
      throw invalidChallenge();
    }
    return payload;
  } catch {
    throw invalidChallenge();
  }
};
