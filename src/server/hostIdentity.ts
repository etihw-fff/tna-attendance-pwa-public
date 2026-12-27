import type { DbExecutor } from './db/types';
import { revokeActorPasskeys } from './security/passkeyStore';

export const hasActiveHostDisplayNameConflict = async (
  db: DbExecutor,
  {
    companyId,
    displayNameKey,
    hostId,
  }: { companyId: string; displayNameKey: string; hostId?: string },
): Promise<boolean> => {
  const result = hostId
    ? await db.execute({
        sql: 'SELECT id FROM hosts WHERE company_id=? AND display_name_key=? AND is_active=1 AND id<>? LIMIT 1',
        args: [companyId, displayNameKey, hostId],
      })
    : await db.execute({
        sql: 'SELECT id FROM hosts WHERE company_id=? AND display_name_key=? AND is_active=1 LIMIT 1',
        args: [companyId, displayNameKey],
      });
  return Boolean(result.rows[0]);
};

export const createActiveHostInsertStatement = ({
  hostId,
  companyId,
  displayName,
  displayNameKey,
  loginName,
  pinHash,
  now,
}: {
  hostId: string;
  companyId: string;
  displayName: string;
  displayNameKey: string;
  loginName: string;
  pinHash: string | null;
  now: number;
}) => ({
  sql: `INSERT INTO hosts
        (id, company_id, display_name, display_name_key, login_name, pin_hash, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  args: [
    hostId,
    companyId,
    displayName,
    displayNameKey,
    loginName,
    pinHash,
    now,
    now,
  ],
});

export const updateActiveHostIdentity = async (
  db: DbExecutor,
  {
    companyId,
    hostId,
    displayName,
    displayNameKey,
    loginName,
    pinHash,
    now,
  }: {
    companyId: string;
    hostId: string;
    displayName: string;
    displayNameKey: string;
    loginName: string;
    pinHash: string | null;
    now: number;
  },
): Promise<boolean> => {
  const result = pinHash
    ? await db.execute({
        sql: 'UPDATE hosts SET display_name=?,display_name_key=?,login_name=?,pin_hash=?,updated_at=? WHERE id=? AND company_id=? AND is_active=1',
        args: [
          displayName,
          displayNameKey,
          loginName,
          pinHash,
          now,
          hostId,
          companyId,
        ],
      })
    : await db.execute({
        sql: 'UPDATE hosts SET display_name=?,display_name_key=?,login_name=?,updated_at=? WHERE id=? AND company_id=? AND is_active=1',
        args: [displayName, displayNameKey, loginName, now, hostId, companyId],
      });
  if (result.rowsAffected === 1 && pinHash) {
    await revokeActorPasskeys(db, {
      companyId,
      actorType: 'host',
      actorId: hostId,
    });
  }
  return result.rowsAffected === 1;
};
