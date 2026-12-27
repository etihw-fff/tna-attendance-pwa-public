/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient, DbExecutor } from '../db/types';
import { hashToken } from './session';
import {
  assertPasskeyGrant,
  consumePasskeyAuthentication,
  issuePasskeyGrant,
  passkeyUserHandle,
  readPasskeyCredential,
  registerPasskeyCredential,
  revokeActorPasskeys,
} from './passkeyStore';
import type { PasskeyAccount } from './passkeyStore';

const account: PasskeyAccount = {
  companyId: 'company-1',
  companyGenerationId: 'generation-1',
  actorType: 'user',
  actorId: 'user-1',
};
const host: PasskeyAccount = {
  ...account,
  actorType: 'host',
  actorId: 'host-1',
};
const now = 1_000_000;
const credential = {
  id: 'example-credential',
  publicKey: 'test-key',
  counter: 0,
};

const withDb = async (action: (db: DbClient) => Promise<void>) => {
  const file = path.join(tmpdir(), 'tna-passkey-' + randomUUID() + '.db');
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('management.sql'));
    await sqlite.execute(
      "INSERT INTO companies(id,generation_id,name) VALUES('company-1','generation-1','Example')",
    );
    await sqlite.execute(
      "INSERT INTO users(id,company_id,display_name,display_name_key,login_name) VALUES('user-1','company-1','User','user','user01')",
    );
    await sqlite.execute(
      "INSERT INTO hosts(id,company_id,display_name,display_name_key,login_name) VALUES('host-1','company-1','Host','host','host01')",
    );
    await action(
      createTestDbClient({
        execute: sqlite.execute.bind(sqlite),
        transaction: sqlite.transaction.bind(sqlite),
      }),
    );
  } finally {
    sqlite.close();
    await Promise.all(
      [file, file + '-wal', file + '-shm'].map((name) =>
        rm(name, { force: true }),
      ),
    );
  }
};

const write = async <T>(
  db: DbClient,
  action: (tx: DbExecutor) => Promise<T>,
): Promise<T> => {
  const tx = await db.transaction('write');
  let committed = false;
  try {
    const result = await action(tx);
    await tx.commit();
    committed = true;
    return result;
  } finally {
    if (!committed) await tx.rollback();
    tx.close();
  }
};

const grant = (db: DbClient, target = account) =>
  write(db, (tx) => issuePasskeyGrant(tx, target, now));

const register = async (db: DbClient) => {
  const permit = await grant(db);
  await write(db, (tx) =>
    registerPasskeyCredential(
      tx,
      account,
      hashToken(permit.token),
      credential,
      now,
    ),
  );
  const saved = await readPasskeyCredential(db, credential.id);
  if (!saved) throw new Error('Credential not saved');
  return saved;
};

test('grant is hashed, account-bound, expiring and replaced by a new approval', async () => {
  await withDb(async (db) => {
    const first = await grant(db);
    const firstHash = hashToken(first.token);
    const rows = await db.execute(
      'SELECT grant_hash FROM passkey_registration_grants',
    );
    expect(rows.rows[0]?.grant_hash).toBe(firstHash);
    expect(rows.rows[0]?.grant_hash).not.toBe(first.token);
    await expect(
      assertPasskeyGrant(db, host, firstHash, now),
    ).rejects.toMatchObject({
      code: 'passkey_grant_invalid',
    });
    await expect(
      assertPasskeyGrant(db, account, firstHash, first.expiresAt),
    ).rejects.toMatchObject({
      code: 'passkey_grant_invalid',
    });
    const second = await grant(db);
    await expect(
      assertPasskeyGrant(db, account, firstHash, now),
    ).rejects.toMatchObject({
      code: 'passkey_grant_invalid',
    });
    await expect(
      assertPasskeyGrant(db, account, hashToken(second.token), now),
    ).resolves.toBeUndefined();
  });
});

test('registration consumes its grant exactly once', async () => {
  await withDb(async (db) => {
    const permit = await grant(db);
    const grantHash = hashToken(permit.token);
    await write(db, (tx) =>
      registerPasskeyCredential(tx, account, grantHash, credential, now),
    );
    expect(await readPasskeyCredential(db, credential.id)).toMatchObject({
      ...account,
      userHandle: passkeyUserHandle(account),
      publicKey: credential.publicKey,
    });
    expect(passkeyUserHandle(account)).not.toBe(passkeyUserHandle(host));
    await expect(
      write(db, (tx) =>
        registerPasskeyCredential(
          tx,
          account,
          grantHash,
          { ...credential, id: 'second' },
          now,
        ),
      ),
    ).rejects.toMatchObject({ code: 'passkey_grant_invalid' });
  });
});

test('failed credential insertion rolls back consumption of the grant', async () => {
  await withDb(async (db) => {
    await register(db);
    const permit = await grant(db);
    const grantHash = hashToken(permit.token);
    await expect(
      write(db, (tx) =>
        registerPasskeyCredential(tx, account, grantHash, credential, now),
      ),
    ).rejects.toBeDefined();
    await expect(
      assertPasskeyGrant(db, account, grantHash, now),
    ).resolves.toBeUndefined();
  });
});

test('a zero-counter authenticator cannot replay an accepted challenge', async () => {
  await withDb(async (db) => {
    const saved = await register(db);
    const challenge = { challenge: 'first-challenge', expiresAt: now + 1000 };
    await write(db, (tx) =>
      consumePasskeyAuthentication(tx, saved, challenge, 0, now),
    );
    await expect(
      write(db, (tx) =>
        consumePasskeyAuthentication(tx, saved, challenge, 0, now),
      ),
    ).rejects.toMatchObject({ code: 'passkey_challenge_reused' });
    await expect(
      write(db, (tx) =>
        consumePasskeyAuthentication(
          tx,
          saved,
          { ...challenge, challenge: 'expired' },
          0,
          now + 1000,
        ),
      ),
    ).rejects.toMatchObject({ code: 'passkey_account_invalid' });
  });
});

test('revocation removes credentials and outstanding grants atomically', async () => {
  await withDb(async (db) => {
    const saved = await register(db);
    const permit = await grant(db);
    await write(db, (tx) => revokeActorPasskeys(tx, account));
    expect(await readPasskeyCredential(db, saved.id)).toBeNull();
    await expect(
      assertPasskeyGrant(db, account, hashToken(permit.token), now),
    ).rejects.toMatchObject({
      code: 'passkey_grant_invalid',
    });
    await expect(
      write(db, (tx) =>
        consumePasskeyAuthentication(
          tx,
          saved,
          { challenge: 'unused', expiresAt: now + 1000 },
          0,
          now,
        ),
      ),
    ).rejects.toMatchObject({ code: 'passkey_account_invalid' });
    expect(
      (
        await db.execute(
          'SELECT challenge_hash FROM passkey_consumed_challenges',
        )
      ).rows,
    ).toHaveLength(0);
  });
});

test('company suspension and generation replacement reject old credentials', async () => {
  await withDb(async (db) => {
    const saved = await register(db);
    const authenticate = () =>
      write(db, (tx) =>
        consumePasskeyAuthentication(
          tx,
          saved,
          { challenge: 'unused', expiresAt: now + 1000 },
          0,
          now,
        ),
      );
    await db.execute(
      "UPDATE companies SET status='inactive' WHERE id='company-1'",
    );
    await expect(authenticate()).rejects.toMatchObject({
      code: 'passkey_account_invalid',
    });
    await db.execute(
      "UPDATE companies SET status='active', generation_id='generation-2' WHERE id='company-1'",
    );
    await expect(authenticate()).rejects.toMatchObject({
      code: 'passkey_account_invalid',
    });
  });
});
