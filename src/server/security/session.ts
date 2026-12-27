import { createHash } from 'node:crypto';
import type { SessionActorType } from '../../utils/runtimeContracts';
import type { DbExecutor } from '../db/types';
import { createId, createOpaqueToken } from '../id';

export const SESSION_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type { SessionActorType } from '../../utils/runtimeContracts';
export type SessionRecord = {
  id: string;
  token: string;
  tokenHash: string;
  csrfToken: string;
  csrfTokenHash: string;
  companyId: string;
  actorType: SessionActorType;
  actorId: string;
  createdAt: number;
  expiresAt: number;
};

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
export const hashCsrfToken = (token: string): string => hashToken(token);

const createRevokeCompanySessionsStatement = (
  companyId: string,
  now: number,
) => ({
  sql: 'UPDATE sessions SET revoked_at=? WHERE company_id=? AND revoked_at IS NULL',
  args: [now, companyId],
});

export const createDeleteCompanySessionsStatement = (companyId: string) => ({
  sql: 'DELETE FROM sessions WHERE company_id = ?',
  args: [companyId],
});

export const revokeCompanySessions = async (
  db: DbExecutor,
  { companyId, now = Date.now() }: { companyId: string; now?: number },
): Promise<number> => {
  const result = await db.execute(
    createRevokeCompanySessionsStatement(companyId, now),
  );
  return result.rowsAffected;
};

export const deleteCompanySessions = async (
  db: DbExecutor,
  companyId: string,
): Promise<number> => {
  const result = await db.execute(
    createDeleteCompanySessionsStatement(companyId),
  );
  return result.rowsAffected;
};

export const createSessionRecord = ({
  companyId,
  actorType,
  actorId,
}: {
  companyId: string;
  actorType: SessionActorType;
  actorId: string;
}): SessionRecord => {
  const token = createOpaqueToken();
  const csrfToken = createOpaqueToken();
  const now = Date.now();
  return {
    id: createId('sess'),
    token,
    tokenHash: hashToken(token),
    csrfToken,
    csrfTokenHash: hashCsrfToken(csrfToken),
    companyId,
    actorType,
    actorId,
    createdAt: now,
    expiresAt: now + SESSION_ABSOLUTE_TTL_MS,
  };
};

export const revokeActorSessions = async (
  db: DbExecutor,
  {
    companyId,
    actorType,
    actorId,
    now = Date.now(),
  }: {
    companyId: string;
    actorType: SessionActorType;
    actorId: string;
    now?: number;
  },
): Promise<number> => {
  const result = await db.execute({
    sql: 'UPDATE sessions SET revoked_at=? WHERE company_id=? AND actor_type=? AND actor_id=? AND revoked_at IS NULL',
    args: [now, companyId, actorType, actorId],
  });
  return result.rowsAffected;
};
