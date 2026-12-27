import { ApiError } from '../http';
import { readNullableDbInteger, readRequiredDbInteger } from '../db/rowValues';
import type { DbExecutor } from '../db/types';

const RATE_LIMIT_WINDOW_MS = 60_000;
const ADMIN_PASSWORD_MAX_ATTEMPTS = 25;
const HOST_REAUTH_RATE_LIMIT_MAX_ATTEMPTS = 20;
const HOST_LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 20;
const HUMAN_FAILURES_PER_MINUTE = 6;

type BucketConfig = {
  tableName: string;
  bucketKey: string;
  maxAttempts: number;
};
type HostSessionIdentity = {
  id: string;
};

const assertFailureCooldown = async (
  db: DbExecutor,
  tableName: string,
  bucketKey: string,
): Promise<void> => {
  const row = (
    await db.execute({
      sql: `SELECT cooldown_until, expires_at FROM ${tableName} WHERE bucket_key=? LIMIT 1`,
      args: [bucketKey],
    })
  ).rows[0];
  if (!row) return;
  const now = Date.now();
  const expiresAt = readRequiredDbInteger(
    row.expires_at,
    `${tableName}.expires_at`,
  );
  const cooldownUntil = readNullableDbInteger(
    row.cooldown_until,
    `${tableName}.cooldown_until`,
  );
  if (expiresAt > now && cooldownUntil !== null && cooldownUntil > now)
    throw new ApiError(
      429,
      '認証の連続入力が多いため、数秒待ってから再試行してください',
      'login_failure_throttled',
    );
};

const hitBucket = async (
  db: DbExecutor,
  { tableName, bucketKey, maxAttempts }: BucketConfig,
): Promise<void> => {
  const now = Date.now();
  const expiresAt = now + RATE_LIMIT_WINDOW_MS;
  await db.execute({
    sql: `INSERT INTO ${tableName} (bucket_key, attempt_count, failure_count, cooldown_until, expires_at)
          VALUES (?, 1, 0, NULL, ?)
          ON CONFLICT(bucket_key) DO UPDATE SET
            attempt_count=CASE WHEN ${tableName}.expires_at <= ? THEN 1 ELSE ${tableName}.attempt_count + 1 END,
            failure_count=CASE WHEN ${tableName}.expires_at <= ? THEN 0 ELSE ${tableName}.failure_count END,
            cooldown_until=CASE WHEN ${tableName}.expires_at <= ? THEN NULL ELSE ${tableName}.cooldown_until END,
            expires_at=CASE WHEN ${tableName}.expires_at <= ? THEN ? ELSE ${tableName}.expires_at END`,
    args: [bucketKey, expiresAt, now, now, now, now, expiresAt],
  });
  const row = (
    await db.execute({
      sql: `SELECT attempt_count FROM ${tableName} WHERE bucket_key=? LIMIT 1`,
      args: [bucketKey],
    })
  ).rows[0];
  if (!row)
    throw new Error(
      `Database row invariant violation: ${tableName} bucket must exist after upsert`,
    );
  const attemptCount = readRequiredDbInteger(
    row.attempt_count,
    `${tableName}.attempt_count`,
  );
  if (attemptCount > maxAttempts)
    throw new ApiError(
      429,
      '認証試行が多すぎます。少し待ってから再試行してください',
      'login_rate_limited',
    );
};

const recordFailure = async (
  db: DbExecutor,
  tableName: string,
  bucketKey: string,
): Promise<void> => {
  const now = Date.now();
  await db.execute({
    sql: `UPDATE ${tableName}
          SET failure_count=failure_count + 1
          WHERE bucket_key=?`,
    args: [bucketKey],
  });
  const row = (
    await db.execute({
      sql: `SELECT failure_count FROM ${tableName} WHERE bucket_key=? LIMIT 1`,
      args: [bucketKey],
    })
  ).rows[0];
  if (!row)
    throw new Error(
      `Database row invariant violation: ${tableName} bucket must exist when recording failure`,
    );
  const failures = readRequiredDbInteger(
    row.failure_count,
    `${tableName}.failure_count`,
  );
  if (failures > HUMAN_FAILURES_PER_MINUTE) {
    const level = failures - HUMAN_FAILURES_PER_MINUTE;
    const delayMs = Math.min(10_000, 2_000 * 2 ** Math.min(2, level - 1));
    await db.execute({
      sql: `UPDATE ${tableName} SET cooldown_until=? WHERE bucket_key=?`,
      args: [now + delayMs, bucketKey],
    });
  }
};

const clearFailures = (db: DbExecutor, tableName: string, bucketKey: string) =>
  db.execute({
    sql: `UPDATE ${tableName}
          SET failure_count=0, cooldown_until=NULL
          WHERE bucket_key=?`,
    args: [bucketKey],
  });

const hostReauthKey = (session: HostSessionIdentity): string =>
  `host_reauth:${session.id}`;

export const assertHostReauthRateLimit = async (
  db: DbExecutor,
  { session }: { session: HostSessionIdentity },
): Promise<void> => {
  const bucketKey = hostReauthKey(session);
  await assertFailureCooldown(db, 'login_rate_limits', bucketKey);
  await hitBucket(db, {
    tableName: 'login_rate_limits',
    bucketKey,
    maxAttempts: HOST_REAUTH_RATE_LIMIT_MAX_ATTEMPTS,
  });
};

export const recordHostReauthFailure = async (
  db: DbExecutor,
  { session }: { session: HostSessionIdentity },
): Promise<void> => {
  await recordFailure(db, 'login_rate_limits', hostReauthKey(session));
};

export const clearHostReauthFailures = (
  db: DbExecutor,
  { session }: { session: HostSessionIdentity },
) => clearFailures(db, 'login_rate_limits', hostReauthKey(session));

type HostLoginIdentity = {
  id: string;
  company_generation_id: string;
};

const hostLoginKey = (actor: HostLoginIdentity): string =>
  `host_login:${JSON.stringify([actor.company_generation_id, actor.id])}`;

export const assertHostLoginRateLimit = async (
  db: DbExecutor,
  actor: HostLoginIdentity,
): Promise<void> => {
  const bucketKey = hostLoginKey(actor);
  await assertFailureCooldown(db, 'login_rate_limits', bucketKey);
  await hitBucket(db, {
    tableName: 'login_rate_limits',
    bucketKey,
    maxAttempts: HOST_LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
  });
};

export const recordHostLoginFailure = (
  db: DbExecutor,
  actor: HostLoginIdentity,
) => recordFailure(db, 'login_rate_limits', hostLoginKey(actor));

export const clearHostLoginFailures = (
  db: DbExecutor,
  actor: HostLoginIdentity,
) => clearFailures(db, 'login_rate_limits', hostLoginKey(actor));

const ADMIN_RATE_LIMIT_KEY = 'admin';

export const assertAdminLoginRateLimit = async (
  db: DbExecutor,
): Promise<void> => {
  await assertFailureCooldown(
    db,
    'admin_login_rate_limits',
    ADMIN_RATE_LIMIT_KEY,
  );
  await hitBucket(db, {
    tableName: 'admin_login_rate_limits',
    bucketKey: ADMIN_RATE_LIMIT_KEY,
    maxAttempts: ADMIN_PASSWORD_MAX_ATTEMPTS,
  });
};

export const recordAdminLoginFailure = (db: DbExecutor) =>
  recordFailure(db, 'admin_login_rate_limits', ADMIN_RATE_LIMIT_KEY);

export const clearAdminLoginFailures = (db: DbExecutor) =>
  clearFailures(db, 'admin_login_rate_limits', ADMIN_RATE_LIMIT_KEY);
