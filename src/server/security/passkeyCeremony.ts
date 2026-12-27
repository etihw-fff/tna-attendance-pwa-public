import { Buffer } from 'node:buffer';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import { buildStrictCookieParts, parseCookies } from '../cookies';
import { ApiError } from '../http';
import type { ApiRequest } from '../http';
import type { DbClient } from '../db/types';
import { readRequiredDbNonEmptyString } from '../db/rowValues';
import { assertActiveSessionActor } from './auth';
import type { AuthSessionSnapshot } from './auth';
import {
  assertPasskeyRequestOrigin,
  createPasskeyChallenge,
  readPasskeyChallenge,
  readPasskeyConfiguration,
} from './passkeyChallenge';
import {
  assertPasskeyAccountActive,
  consumePasskeyAuthentication,
  passkeyUserHandle,
  readPasskeyCredential,
  readPasskeyCredentialIds,
  registerPasskeyCredential,
} from './passkeyStore';
import type { PasskeyAccount } from './passkeyStore';
import { createVerifiedPasskeySession } from './loginSession';
import { writeSecurityEvent } from './securityEvents';

const COOKIE = 'tna_passkey_challenge';
const invalid = () =>
  new ApiError(401, 'パスキーを確認できませんでした', 'passkey_invalid');

export const requirePasskeyOrigin = (req: ApiRequest) => {
  const config = readPasskeyConfiguration();
  if (!config) {
    throw new ApiError(404, 'パスキーは利用できません', 'passkey_disabled');
  }
  assertPasskeyRequestOrigin(config, req.headers.origin);
  return config;
};
type Config = ReturnType<typeof requirePasskeyOrigin>;

const decode = (value: string) =>
  Uint8Array.from(Buffer.from(value, 'base64url'));

const challengeCookie = (envelope: string, maxAgeSeconds = 300) =>
  [
    `${COOKIE}=${encodeURIComponent(envelope)}`,
    ...buildStrictCookieParts({ maxAgeSeconds, httpOnly: true }),
  ].join('; ');

export const clearPasskeyChallengeCookie = () => challengeCookie('', 0);

const readChallenge = (
  req: ApiRequest,
  config: Config,
  purpose: 'registration' | 'authentication' | 'confirmation',
) => readPasskeyChallenge(parseCookies(req)[COOKIE] || '', config, purpose);

const accountForSession = (session: AuthSessionSnapshot): PasskeyAccount => ({
  companyId: session.company_id,
  companyGenerationId: session.company_generation_id,
  actorType: session.actor_type,
  actorId: session.actor_id,
});

export const beginPasskeyRegistration = async (
  db: DbClient,
  req: ApiRequest,
  session: AuthSessionSnapshot,
) => {
  const config = requirePasskeyOrigin(req);
  const account = accountForSession(session);
  await assertActiveSessionActor(db, session);
  const table = account.actorType === 'host' ? 'hosts' : 'users';
  const identity = (
    await db.execute({
      sql: `SELECT a.login_name,a.display_name,c.name AS company_name
            FROM ${table} a INNER JOIN companies c ON c.id=a.company_id
            WHERE a.id=? AND a.company_id=? AND c.generation_id=?
              AND a.is_active=1 AND c.status='active' AND c.delete_state IS NULL`,
      args: [account.actorId, account.companyId, account.companyGenerationId],
    })
  ).rows[0];
  if (!identity) throw invalid();
  const loginName = readRequiredDbNonEmptyString(
    identity.login_name,
    'actor.login_name',
  );
  const displayName = readRequiredDbNonEmptyString(
    identity.display_name,
    'actor.display_name',
  );
  const companyName = readRequiredDbNonEmptyString(
    identity.company_name,
    'company.name',
  );
  const ids = await readPasskeyCredentialIds(db, account);
  const challenge = createPasskeyChallenge(config, {
    purpose: 'registration',
    sessionId: session.id,
    companyGenerationId: account.companyGenerationId,
    actorType: account.actorType,
    actorId: account.actorId,
  });
  const handle = passkeyUserHandle(account);
  const options = await generateRegistrationOptions({
    rpName: 'TNA Attendance',
    rpID: config.rpID,
    userName: loginName,
    userDisplayName: displayName + ' (' + companyName + ')',
    userID: decode(handle),
    challenge: decode(challenge.challenge),
    timeout: 120_000,
    attestationType: 'none',
    excludeCredentials: ids.map((id) => ({ id })),
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'required',
    },
  });
  if (options.challenge !== challenge.challenge)
    throw new Error('Challenge encoding mismatch');
  return { options, cookie: challengeCookie(challenge.envelope) };
};

export const finishPasskeyRegistration = async (
  db: DbClient,
  req: ApiRequest,
  session: AuthSessionSnapshot,
  response: RegistrationResponseJSON,
): Promise<void> => {
  const config = requirePasskeyOrigin(req);
  const account = accountForSession(session);
  const challenge = readChallenge(req, config, 'registration');
  const scope = challenge.scope;
  if (
    scope.purpose !== 'registration' ||
    scope.sessionId !== session.id ||
    scope.companyGenerationId !== account.companyGenerationId ||
    scope.actorType !== account.actorType ||
    scope.actorId !== account.actorId ||
    response.id !== response.rawId
  ) {
    throw invalid();
  }
  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: config.origin,
    expectedRPID: config.rpID,
    requireUserVerification: true,
  }).catch(() => {
    throw invalid();
  });
  if (!verification.verified || !verification.registrationInfo) throw invalid();
  const credential = verification.registrationInfo.credential;
  await runManagementCompanyWriteTransaction(
    db,
    account.companyId,
    async (tx) => {
      await assertActiveSessionActor(tx, session);
      if (challenge.expiresAt <= Date.now()) throw invalid();
      await registerPasskeyCredential(tx, account, challenge, {
        id: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
      });
      await writeSecurityEvent(tx, {
        companyId: account.companyId,
        companyGenerationId: account.companyGenerationId,
        actorType: account.actorType,
        actorId: account.actorId,
        action: 'auth.passkey.register',
        outcome: 'success',
      });
    },
    { expectedCompanyGenerationId: account.companyGenerationId },
  );
};

// Restore the local UI hint for an already registered or synced passkey.
// This ceremony never replaces the logged-in session or changes accounts.
export const beginPasskeyConfirmation = async (
  db: DbClient,
  req: ApiRequest,
  session: AuthSessionSnapshot,
) => {
  const config = requirePasskeyOrigin(req);
  await assertActiveSessionActor(db, session);
  const account = accountForSession(session);
  await assertPasskeyAccountActive(db, account);
  const ids = await readPasskeyCredentialIds(db, account);
  if (!ids.length) {
    throw new ApiError(
      404,
      '登録済みのパスキーがありません',
      'passkey_not_registered',
    );
  }
  const challenge = createPasskeyChallenge(config, {
    purpose: 'confirmation',
    sessionId: session.id,
    companyGenerationId: account.companyGenerationId,
    actorType: account.actorType,
    actorId: account.actorId,
  });
  const options = await generateAuthenticationOptions({
    rpID: config.rpID,
    challenge: decode(challenge.challenge),
    timeout: 120_000,
    userVerification: 'required',
    allowCredentials: ids.map((id) => ({ id })),
  });
  if (options.challenge !== challenge.challenge)
    throw new Error('Challenge encoding mismatch');
  return { options, cookie: challengeCookie(challenge.envelope) };
};

export const finishPasskeyConfirmation = async (
  db: DbClient,
  req: ApiRequest,
  session: AuthSessionSnapshot,
  response: AuthenticationResponseJSON,
): Promise<void> => {
  const config = requirePasskeyOrigin(req);
  const account = accountForSession(session);
  const challenge = readChallenge(req, config, 'confirmation');
  const scope = challenge.scope;
  if (
    scope.purpose !== 'confirmation' ||
    scope.sessionId !== session.id ||
    scope.companyGenerationId !== account.companyGenerationId ||
    scope.actorType !== account.actorType ||
    scope.actorId !== account.actorId ||
    response.id !== response.rawId
  ) {
    throw invalid();
  }
  const credential = await readPasskeyCredential(db, response.id);
  if (
    !credential ||
    credential.companyId !== account.companyId ||
    credential.companyGenerationId !== account.companyGenerationId ||
    credential.actorType !== account.actorType ||
    credential.actorId !== account.actorId ||
    (response.response.userHandle !== undefined &&
      response.response.userHandle !== credential.userHandle)
  ) {
    throw invalid();
  }
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: config.origin,
    expectedRPID: config.rpID,
    requireUserVerification: true,
    credential: {
      id: credential.id,
      publicKey: decode(credential.publicKey),
      counter: credential.counter,
    },
  }).catch(() => {
    throw invalid();
  });
  if (!verification.verified) throw invalid();
  await runManagementCompanyWriteTransaction(
    db,
    account.companyId,
    async (tx) => {
      await assertActiveSessionActor(tx, session);
      await consumePasskeyAuthentication(
        tx,
        credential,
        challenge,
        verification.authenticationInfo.newCounter,
      );
    },
    { expectedCompanyGenerationId: account.companyGenerationId },
  );
};

export const beginPasskeyAuthentication = async (req: ApiRequest) => {
  const config = requirePasskeyOrigin(req);
  const challenge = createPasskeyChallenge(config, {
    purpose: 'authentication',
  });
  const options = await generateAuthenticationOptions({
    rpID: config.rpID,
    challenge: decode(challenge.challenge),
    timeout: 120_000,
    userVerification: 'required',
  });
  if (options.challenge !== challenge.challenge)
    throw new Error('Challenge encoding mismatch');
  return { options, cookie: challengeCookie(challenge.envelope) };
};

export const finishPasskeyAuthentication = async (
  db: DbClient,
  req: ApiRequest,
  response: AuthenticationResponseJSON,
) => {
  const config = requirePasskeyOrigin(req);
  const challenge = readChallenge(req, config, 'authentication');
  if (response.id !== response.rawId) throw invalid();
  const credential = await readPasskeyCredential(db, response.id);
  if (!credential || response.response.userHandle !== credential.userHandle) {
    throw invalid();
  }
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: config.origin,
    expectedRPID: config.rpID,
    requireUserVerification: true,
    credential: {
      id: credential.id,
      publicKey: decode(credential.publicKey),
      counter: credential.counter,
    },
  }).catch(() => {
    throw invalid();
  });
  if (!verification.verified) throw invalid();
  return createVerifiedPasskeySession(
    db,
    credential,
    challenge,
    verification.authenticationInfo.newCounter,
  );
};
