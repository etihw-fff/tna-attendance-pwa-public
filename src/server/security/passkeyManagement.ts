import { ApiError } from '../http';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import type { DbClient } from '../db/types';
import { assertActiveSessionActor } from './auth';
import type { AuthSessionSnapshot } from './auth';
import { consumeHostSensitiveVerification } from './hostSensitiveVerification';
import {
  assertPasskeyAccountActive,
  readPasskeyCredentialIds,
  revokeActorPasskeys,
} from './passkeyStore';
import type { PasskeyAccount } from './passkeyStore';
import { writeSecurityEvent } from './securityEvents';
import { revokeActorSessions } from './session';

export const manageUserPasskeys = async (
  db: DbClient,
  session: AuthSessionSnapshot,
  userId: string,
) =>
  runManagementCompanyWriteTransaction(
    db,
    session.company_id,
    async (tx) => {
      if (session.actor_type !== 'host') {
        throw new ApiError(
          403,
          'この操作を行う権限がありません',
          'actor_type_forbidden',
        );
      }
      await assertActiveSessionActor(tx, session);
      await consumeHostSensitiveVerification(tx, session);
      const account: PasskeyAccount = {
        companyId: session.company_id,
        companyGenerationId: session.company_generation_id,
        actorType: 'user',
        actorId: userId,
      };
      await assertPasskeyAccountActive(tx, account);
      await revokeActorPasskeys(tx, account);
      await revokeActorSessions(tx, account);
      await writeSecurityEvent(tx, {
        companyId: account.companyId,
        companyGenerationId: account.companyGenerationId,
        actorType: 'host',
        actorId: session.actor_id,
        action: 'auth.passkey.revoke',
        outcome: 'success',
        details: { targetActorType: 'user', targetActorId: userId },
      });
    },
    { expectedCompanyGenerationId: session.company_generation_id },
  );

// The Admin route must authenticate and consume fresh Password + TOTP verification before calling.
export const manageHostPasskeys = async (
  db: DbClient,
  target: { companyId: string; companyGenerationId: string; hostId: string },
) =>
  runManagementCompanyWriteTransaction(
    db,
    target.companyId,
    async (tx) => {
      const account: PasskeyAccount = {
        companyId: target.companyId,
        companyGenerationId: target.companyGenerationId,
        actorType: 'host',
        actorId: target.hostId,
      };
      await assertPasskeyAccountActive(tx, account);
      await revokeActorPasskeys(tx, account);
      await revokeActorSessions(tx, account);
      await writeSecurityEvent(tx, {
        companyId: account.companyId,
        companyGenerationId: account.companyGenerationId,
        actorType: 'admin',
        action: 'auth.passkey.revoke',
        outcome: 'success',
        details: { targetActorType: 'host', targetActorId: target.hostId },
      });
    },
    { expectedCompanyGenerationId: target.companyGenerationId },
  );

// Only the authenticated actor can remove their own credentials.
export const revokeOwnPasskeys = async (
  db: DbClient,
  session: AuthSessionSnapshot,
): Promise<string[]> =>
  runManagementCompanyWriteTransaction(
    db,
    session.company_id,
    async (tx) => {
      await assertActiveSessionActor(tx, session);
      const account: PasskeyAccount = {
        companyId: session.company_id,
        companyGenerationId: session.company_generation_id,
        actorType: session.actor_type,
        actorId: session.actor_id,
      };
      await assertPasskeyAccountActive(tx, account);
      const ids = await readPasskeyCredentialIds(tx, account);
      await revokeActorPasskeys(tx, account);
      // Keep this session so the actor can register again. Invalidate others.
      await tx.execute({
        sql: `UPDATE sessions SET revoked_at=? WHERE company_id=?
              AND actor_type=? AND actor_id=? AND id<>? AND revoked_at IS NULL`,
        args: [
          Date.now(),
          account.companyId,
          account.actorType,
          account.actorId,
          session.id,
        ],
      });
      await writeSecurityEvent(tx, {
        companyId: account.companyId,
        companyGenerationId: account.companyGenerationId,
        actorType: account.actorType,
        actorId: account.actorId,
        action: 'auth.passkey.revoke',
        outcome: 'success',
        details: { self: true, credentialCount: ids.length },
      });
      return ids;
    },
    { expectedCompanyGenerationId: session.company_generation_id },
  );
