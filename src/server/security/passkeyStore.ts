import { createHash } from 'node:crypto';
import { ApiError } from '../http';
import { createOpaqueToken } from '../id';
import type { DbExecutor } from '../db/types';
import {
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import type { SessionActorType } from './session';
import { hashToken } from './session';

const GRANT_TTL_MS = 10 * 60 * 1000;
const MAX_CREDENTIALS = 5;

export type PasskeyAccount = {
  companyId: string;
  companyGenerationId: string;
  actorType: SessionActorType;
  actorId: string;
};

export type PasskeyCredential = PasskeyAccount & {
  id: string;
  userHandle: string;
  publicKey: string;
  counter: number;
};

const actorColumn = (actorType: SessionActorType) =>
  actorType === 'host' ? 'host_id' : 'user_id';

const actorReferences = (account: PasskeyAccount) => [
  account.actorType === 'host' ? account.actorId : null,
  account.actorType === 'user' ? account.actorId : null,
];

const invalidAccount = () =>
  new ApiError(
    401,
    'アカウントを確認できませんでした',
    'passkey_account_invalid',
  );

const invalidGrant = () =>
  new ApiError(403, '登録許可を確認できませんでした', 'passkey_grant_invalid');

export const assertPasskeyAccountActive = async (
  db: DbExecutor,
  account: PasskeyAccount,
): Promise<void> => {
  const table = account.actorType === 'host' ? 'hosts' : 'users';
  const result = await db.execute({
    sql: `SELECT a.id FROM ${table} a
          JOIN companies c ON c.id=a.company_id
          WHERE a.id=? AND a.company_id=? AND c.generation_id=?
            AND a.is_active=1 AND c.status='active' AND c.delete_state IS NULL`,
    args: [account.actorId, account.companyId, account.companyGenerationId],
  });
  if (!result.rows[0]) throw invalidAccount();
};

export const passkeyUserHandle = (account: PasskeyAccount): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        'tna-passkey-user-v1',
        account.companyGenerationId,
        account.actorType,
        account.actorId,
      ]),
    )
    .digest('base64url');

// Authorization and a write transaction are the responsibility of the caller.
export const issuePasskeyGrant = async (
  tx: DbExecutor,
  account: PasskeyAccount,
  now = Date.now(),
) => {
  await assertPasskeyAccountActive(tx, account);
  const token = createOpaqueToken();
  const expiresAt = now + GRANT_TTL_MS;
  await tx.execute({
    sql: `DELETE FROM passkey_registration_grants WHERE ${actorColumn(account.actorType)}=?`,
    args: [account.actorId],
  });
  await tx.execute({
    sql: `INSERT INTO passkey_registration_grants
          (grant_hash,company_id,company_generation_id,host_id,user_id,expires_at,created_at)
          VALUES(?,?,?,?,?,?,?)`,
    args: [
      hashToken(token),
      account.companyId,
      account.companyGenerationId,
      ...actorReferences(account),
      expiresAt,
      now,
    ],
  });
  return { token, expiresAt };
};

export const assertPasskeyGrant = async (
  db: DbExecutor,
  account: PasskeyAccount,
  grantHash: string,
  now = Date.now(),
): Promise<void> => {
  await assertPasskeyAccountActive(db, account);
  const result = await db.execute({
    sql: `SELECT grant_hash FROM passkey_registration_grants
          WHERE grant_hash=? AND company_id=? AND company_generation_id=?
            AND ${actorColumn(account.actorType)}=? AND expires_at>?`,
    args: [
      grantHash,
      account.companyId,
      account.companyGenerationId,
      account.actorId,
      now,
    ],
  });
  if (!result.rows[0]) throw invalidGrant();
};

// Caller must verify WebAuthn and the current session before this transaction.
export const registerPasskeyCredential = async (
  tx: DbExecutor,
  account: PasskeyAccount,
  grantHash: string,
  credential: { id: string; publicKey: string; counter: number },
  now = Date.now(),
): Promise<void> => {
  await assertPasskeyGrant(tx, account, grantHash, now);
  const count = await tx.execute({
    sql: `SELECT COUNT(*) AS count FROM passkey_credentials
          WHERE company_id=? AND company_generation_id=? AND ${actorColumn(account.actorType)}=?`,
    args: [account.companyId, account.companyGenerationId, account.actorId],
  });
  if (
    readRequiredDbInteger(count.rows[0]?.count, 'passkey count') >=
    MAX_CREDENTIALS
  ) {
    throw new ApiError(
      409,
      '登録できるパスキーの上限に達しました',
      'passkey_limit',
    );
  }
  const consumed = await tx.execute({
    sql: `DELETE FROM passkey_registration_grants
          WHERE grant_hash=? AND company_id=? AND company_generation_id=?
            AND ${actorColumn(account.actorType)}=? AND expires_at>?`,
    args: [
      grantHash,
      account.companyId,
      account.companyGenerationId,
      account.actorId,
      now,
    ],
  });
  if (consumed.rowsAffected !== 1) throw invalidGrant();
  await tx.execute({
    sql: `INSERT INTO passkey_credentials
          (id,company_id,company_generation_id,host_id,user_id,user_handle,public_key,counter,created_at)
          VALUES(?,?,?,?,?,?,?,?,?)`,
    args: [
      credential.id,
      account.companyId,
      account.companyGenerationId,
      ...actorReferences(account),
      passkeyUserHandle(account),
      credential.publicKey,
      credential.counter,
      now,
    ],
  });
};

export const readPasskeyCredential = async (
  db: DbExecutor,
  id: string,
): Promise<PasskeyCredential | null> => {
  const row = (
    await db.execute({
      sql: 'SELECT * FROM passkey_credentials WHERE id=?',
      args: [id],
    })
  ).rows[0];
  if (!row) return null;
  const actorType = row.host_id === null ? 'user' : 'host';
  const account: PasskeyAccount = {
    companyId: readRequiredDbNonEmptyString(
      row.company_id,
      'passkey.company_id',
    ),
    companyGenerationId: readRequiredDbNonEmptyString(
      row.company_generation_id,
      'passkey.company_generation_id',
    ),
    actorType,
    actorId: readRequiredDbNonEmptyString(
      row[actorColumn(actorType)],
      'passkey.actor_id',
    ),
  };
  return {
    ...account,
    id: readRequiredDbNonEmptyString(row.id, 'passkey.id'),
    userHandle: readRequiredDbNonEmptyString(
      row.user_handle,
      'passkey.user_handle',
    ),
    publicKey: readRequiredDbNonEmptyString(
      row.public_key,
      'passkey.public_key',
    ),
    counter: readRequiredDbInteger(row.counter, 'passkey.counter'),
  };
};

// Must run atomically with creation of the authenticated session.
export const consumePasskeyAuthentication = async (
  tx: DbExecutor,
  credential: PasskeyCredential,
  challenge: { challenge: string; expiresAt: number },
  newCounter: number,
  now = Date.now(),
): Promise<void> => {
  await assertPasskeyAccountActive(tx, credential);
  if (
    challenge.expiresAt <= now ||
    !Number.isSafeInteger(newCounter) ||
    newCounter < 0 ||
    ((credential.counter !== 0 || newCounter !== 0) &&
      newCounter <= credential.counter)
  ) {
    throw invalidAccount();
  }
  const consumed = await tx.execute({
    sql: 'INSERT INTO passkey_consumed_challenges(challenge_hash,expires_at) VALUES(?,?) ON CONFLICT(challenge_hash) DO NOTHING',
    args: [hashToken(challenge.challenge), challenge.expiresAt],
  });
  if (consumed.rowsAffected !== 1) {
    throw new ApiError(
      401,
      '認証をやり直してください',
      'passkey_challenge_reused',
    );
  }
  const updated = await tx.execute({
    sql: `UPDATE passkey_credentials SET counter=?,last_used_at=?
          WHERE id=? AND company_id=? AND company_generation_id=? AND counter=?
            AND public_key=? AND ${actorColumn(credential.actorType)}=?`,
    args: [
      newCounter,
      now,
      credential.id,
      credential.companyId,
      credential.companyGenerationId,
      credential.counter,
      credential.publicKey,
      credential.actorId,
    ],
  });
  if (updated.rowsAffected !== 1) throw invalidAccount();
};

export const revokeActorPasskeys = async (
  tx: DbExecutor,
  account: Pick<PasskeyAccount, 'actorType' | 'actorId' | 'companyId'>,
): Promise<void> => {
  const column = actorColumn(account.actorType);
  for (const table of ['passkey_credentials', 'passkey_registration_grants']) {
    await tx.execute({
      sql: `DELETE FROM ${table} WHERE company_id=? AND ${column}=?`,
      args: [account.companyId, account.actorId],
    });
  }
};

export const readPasskeyCredentialIds = async (
  db: DbExecutor,
  account: PasskeyAccount,
): Promise<string[]> => {
  const result = await db.execute({
    sql: `SELECT id FROM passkey_credentials
          WHERE company_id=? AND company_generation_id=? AND ${actorColumn(account.actorType)}=?`,
    args: [account.companyId, account.companyGenerationId, account.actorId],
  });
  return result.rows.map((row) =>
    readRequiredDbNonEmptyString(row.id, 'passkey.id'),
  );
};
