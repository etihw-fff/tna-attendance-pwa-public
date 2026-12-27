import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../src/server/db/schema';
import { createTestDbClient } from '../src/server/db/testClient';
import type { DbClient } from '../src/server/db/types';
import type { ApiRequest } from '../src/server/http';
import { requireSession } from '../src/server/security/auth';
import {
  beginPasskeyRegistration,
  finishPasskeyRegistration,
  beginPasskeyAuthentication,
  finishPasskeyAuthentication,
} from '../src/server/security/passkeyCeremony';
import {
  manageHostPasskeys,
  manageUserPasskeys,
} from '../src/server/security/passkeyManagement';
import { createSessionRecord } from '../src/server/security/session';
import type { SessionActorType } from '../src/server/security/session';
import {
  passkeyRegistrationBodySchema,
  passkeyAuthenticationBodySchema,
} from '../src/server/validation/passkey';

const origin = 'https://attendance.example.test';
const companyId = 'company-1';
const companyGenerationId = 'generation-1';

const request = (cookie = '', csrf = ''): ApiRequest => ({
  method: 'POST',
  headers: { origin, cookie, 'x-tna-csrf': csrf },
  query: {},
  body: {},
});

const seedSession = async (db: DbClient, actorType: SessionActorType) => {
  const session = createSessionRecord({
    companyId,
    actorType,
    actorId: actorType + '-1',
  });
  const now = Date.now();
  await db.execute({
    sql: `INSERT INTO sessions
          (id,company_id,actor_type,actor_id,token_hash,csrf_token_hash,expires_at,
           revoked_at,reauthenticated_at,created_at,last_seen_at)
          VALUES(?,?,?,?,?,?,?,NULL,?,?,?)`,
    args: [
      session.id,
      companyId,
      actorType,
      session.actorId,
      session.tokenHash,
      session.csrfTokenHash,
      session.expiresAt,
      now,
      now,
      now,
    ],
  });
  const req = request('tna_session=' + session.token, session.csrfToken);
  return { req, snapshot: await requireSession(db, req) };
};

for (const role of ['user', 'host'] as const) {
  test(
    'virtual authenticator registers, signs in and revokes a ' +
      role +
      ' passkey',
    async ({ page, browserName }) => {
      test.skip(
        browserName !== 'chromium',
        'Chromium CDP virtual authenticator required',
      );
      const originalEnv = {
        APP_SECRET: process.env.APP_SECRET,
        APP_SECRET_VERSION: process.env.APP_SECRET_VERSION,
        PASSKEY_ORIGIN: process.env.PASSKEY_ORIGIN,
      };
      process.env.APP_SECRET = 'passkey-browser-test-only-'.repeat(4);
      process.env.APP_SECRET_VERSION = 'v2';
      process.env.PASSKEY_ORIGIN = origin;
      const file = path.join(tmpdir(), 'tna-webauthn-' + randomUUID() + '.db');
      const sqlite = createClient({ url: 'file:' + file });
      const cdp = await page.context().newCDPSession(page);
      try {
        await runSqlScript(sqlite, await readSchemaSql('management.sql'));
        await sqlite.execute(
          "INSERT INTO companies(id,generation_id,name) VALUES('company-1','generation-1','Example')",
        );
        for (const actor of ['user', 'host']) {
          const table = actor === 'user' ? 'users' : 'hosts';
          await sqlite.execute({
            sql:
              'INSERT INTO ' +
              table +
              '(id,company_id,display_name,display_name_key,login_name,pin_hash) VALUES(?,?,?,?,?,?)',
            args: [
              actor + '-1',
              companyId,
              actor,
              actor,
              actor + '01',
              'test-pin-hash',
            ],
          });
        }
        const db = createTestDbClient({
          execute: sqlite.execute.bind(sqlite),
          transaction: sqlite.transaction.bind(sqlite),
        });
        const current = await seedSession(db, role);
        const host = role === 'host' ? current : await seedSession(db, 'host');
        const target = { companyId, companyGenerationId, hostId: 'host-1' };
        const grant =
          role === 'user'
            ? await manageUserPasskeys(db, host.snapshot, 'user-1', 'issue')
            : await manageHostPasskeys(db, target, 'issue');
        if (!grant) throw new Error('Registration grant missing');

        // Use an intercepted HTTPS origin. The browser makes no external request,
        // and all persistence uses an isolated temporary SQLite database.
        await page.route(origin + '/**', (route) =>
          route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><title>Virtual authenticator test</title>',
          }),
        );
        await page.goto(origin);
        await cdp.send('WebAuthn.enable');
        await cdp.send('WebAuthn.addVirtualAuthenticator', {
          options: {
            protocol: 'ctap2',
            transport: 'internal',
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
            automaticPresenceSimulation: true,
          },
        });

        const registration = await beginPasskeyRegistration(
          db,
          current.req,
          current.snapshot,
          grant.token,
        );
        const registrationResponse = await page.evaluate(async (options) => {
          const decode = (value: string) =>
            Uint8Array.from(
              atob(value.replace(/-/g, '+').replace(/_/g, '/')),
              (c) => c.charCodeAt(0),
            );
          const encode = (value: ArrayBuffer) =>
            btoa(String.fromCharCode(...new Uint8Array(value)))
              .replace(/\+/g, '-')
              .replace(/\//g, '_')
              .replace(/=+$/g, '');
          const credential = await navigator.credentials.create({
            publicKey: {
              rp: options.rp,
              user: { ...options.user, id: decode(options.user.id) },
              challenge: decode(options.challenge),
              pubKeyCredParams: options.pubKeyCredParams,
              timeout: options.timeout,
              attestation: 'none',
              authenticatorSelection: {
                residentKey: 'required',
                userVerification: 'required',
              },
            },
          });
          if (
            !(credential instanceof PublicKeyCredential) ||
            !(credential.response instanceof AuthenticatorAttestationResponse)
          )
            throw new Error('Registration failed');
          return {
            id: credential.id,
            rawId: encode(credential.rawId),
            type: credential.type,
            response: {
              clientDataJSON: encode(credential.response.clientDataJSON),
              attestationObject: encode(credential.response.attestationObject),
            },
            clientExtensionResults: {},
          };
        }, registration.options);
        const registrationRequest = request(
          current.req.headers.cookie + '; ' + registration.cookie.split(';')[0],
          current.req.headers['x-tna-csrf'],
        );
        const registrationBody =
          passkeyRegistrationBodySchema.parse(registrationResponse);
        await finishPasskeyRegistration(
          db,
          registrationRequest,
          current.snapshot,
          registrationBody,
        );
        await expect(
          finishPasskeyRegistration(
            db,
            registrationRequest,
            current.snapshot,
            registrationBody,
          ),
        ).rejects.toBeDefined();
        expect(
          (await db.execute('SELECT id FROM passkey_credentials')).rows,
        ).toHaveLength(1);

        const authentication = await beginPasskeyAuthentication(request());
        const authenticationResponse = await page.evaluate(async (options) => {
          const decode = (value: string) =>
            Uint8Array.from(
              atob(value.replace(/-/g, '+').replace(/_/g, '/')),
              (c) => c.charCodeAt(0),
            );
          const encode = (value: ArrayBuffer) =>
            btoa(String.fromCharCode(...new Uint8Array(value)))
              .replace(/\+/g, '-')
              .replace(/\//g, '_')
              .replace(/=+$/g, '');
          const credential = await navigator.credentials.get({
            publicKey: {
              challenge: decode(options.challenge),
              rpId: options.rpId,
              timeout: options.timeout,
              userVerification: 'required',
            },
          });
          if (
            !(credential instanceof PublicKeyCredential) ||
            !(credential.response instanceof AuthenticatorAssertionResponse)
          )
            throw new Error('Authentication failed');
          return {
            id: credential.id,
            rawId: encode(credential.rawId),
            type: credential.type,
            response: {
              clientDataJSON: encode(credential.response.clientDataJSON),
              authenticatorData: encode(credential.response.authenticatorData),
              signature: encode(credential.response.signature),
              userHandle: credential.response.userHandle
                ? encode(credential.response.userHandle)
                : undefined,
            },
            clientExtensionResults: {},
          };
        }, authentication.options);
        const body = passkeyAuthenticationBodySchema.parse(
          authenticationResponse,
        );
        const authRequest = request(authentication.cookie.split(';')[0]);
        const invalidBody = {
          ...body,
          response: { ...body.response, signature: 'AA' },
        };
        await expect(
          finishPasskeyAuthentication(db, authRequest, invalidBody),
        ).rejects.toBeDefined();
        const result = await finishPasskeyAuthentication(db, authRequest, body);
        expect(result.payload.role).toBe(role);
        expect(result.session.actorId).toBe(role + '-1');
        await expect(
          finishPasskeyAuthentication(db, authRequest, body),
        ).rejects.toBeDefined();
        expect(
          (
            await db.execute(
              "SELECT id FROM security_events WHERE action='auth.passkey.login' AND outcome='success'",
            )
          ).rows,
        ).toHaveLength(1);

        if (role === 'user') {
          const refreshedHost = await seedSession(db, 'host');
          await manageUserPasskeys(
            db,
            refreshedHost.snapshot,
            'user-1',
            'revoke',
          );
        } else {
          await manageHostPasskeys(db, target, 'revoke');
        }
        expect(
          (await db.execute('SELECT id FROM passkey_credentials')).rows,
        ).toHaveLength(0);
        const sessionRows = await db.execute({
          sql: 'SELECT revoked_at FROM sessions WHERE id=?',
          args: [result.session.id],
        });
        expect(sessionRows.rows[0]?.revoked_at).not.toBeNull();
        await expect(
          finishPasskeyAuthentication(db, authRequest, body),
        ).rejects.toBeDefined();
      } finally {
        await cdp.detach();
        sqlite.close();
        await Promise.all(
          [file, file + '-wal', file + '-shm'].map((name) =>
            rm(name, { force: true }),
          ),
        );
        for (const [key, value] of Object.entries(originalEnv)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    },
  );
}
