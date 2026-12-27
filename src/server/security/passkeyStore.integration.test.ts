/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient, DbExecutor } from '../db/types';
import {
  consumePasskeyAuthentication,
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

const registrationChallenge = {
  challenge: 'registration-challenge',
  expiresAt: now + 1000,
};

const register = async (db: DbClient) => {
  await write(db, (tx) =>
    registerPasskeyCredential(
      tx,
      account,
      registrationChallenge,
      credential,
      now,
    ),
  );
  const saved = await readPasskeyCredential(db, credential.id);
  if (!saved) throw new Error('Credential not saved');
  return saved;
};

test('registration without a grant consumes its challenge exactly once', async () => {
  await withDb(async (db) => {
    expect(await register(db)).toMatchObject({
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
          registrationChallenge,
          { ...credential, id: 'second' },
          now,
        ),
      ),
    ).rejects.toMatchObject({ code: 'passkey_challenge_reused' });
  });
});

test('registration rejects expired challenges and inactive accounts', async () => {
  await withDb(async (db) => {
    await expect(
      write(db, (tx) =>
        registerPasskeyCredential(
          tx,
          account,
          registrationChallenge,
          credential,
          registrationChallenge.expiresAt,
        ),
      ),
    ).rejects.toMatchObject({ code: 'passkey_account_invalid' });
    await db.execute("UPDATE users SET is_active=0 WHERE id='user-1'");
    await expect(register(db)).rejects.toMatchObject({
      code: 'passkey_account_invalid',
    });
  });
});

test('failed credential insertion rolls back consumption of the challenge', async () => {
  await withDb(async (db) => {
    await register(db);
    const challenge = { ...registrationChallenge, challenge: 'second' };
    await expect(
      write(db, (tx) =>
        registerPasskeyCredential(tx, account, challenge, credential, now),
      ),
    ).rejects.toBeDefined();
    await expect(
      write(db, (tx) =>
        registerPasskeyCredential(
          tx,
          account,
          challenge,
          { ...credential, id: 'second' },
          now,
        ),
      ),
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

test('revocation removes credentials and rejects subsequent authentication', async () => {
  await withDb(async (db) => {
    const saved = await register(db);
    await write(db, (tx) => revokeActorPasskeys(tx, account));
    expect(await readPasskeyCredential(db, saved.id)).toBeNull();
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
    ).toHaveLength(1);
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
