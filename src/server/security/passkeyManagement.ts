import { ApiError } from '../http';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import type { DbClient } from '../db/types';
import { assertActiveSessionActor } from './auth';
import type { AuthSessionSnapshot } from './auth';
import { consumeHostSensitiveVerification } from './hostSensitiveVerification';
import {
  assertPasskeyAccountActive,
  issuePasskeyGrant,
  revokeActorPasskeys,
} from './passkeyStore';
import type { PasskeyAccount } from './passkeyStore';
import { writeSecurityEvent } from './securityEvents';
import { revokeActorSessions } from './session';

type Action = 'issue' | 'revoke';

export const manageUserPasskeys = async (
  db: DbClient,
  session: AuthSessionSnapshot,
  userId: string,
  action: Action,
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
      const grant =
        action === 'issue' ? await issuePasskeyGrant(tx, account) : null;
      if (action === 'revoke') {
        await revokeActorPasskeys(tx, account);
        await revokeActorSessions(tx, account);
      }
      await writeSecurityEvent(tx, {
        companyId: account.companyId,
        companyGenerationId: account.companyGenerationId,
        actorType: 'host',
        actorId: session.actor_id,
        action: 'auth.passkey.' + action,
        outcome: 'success',
        details: { targetActorType: 'user', targetActorId: userId },
      });
      return grant;
    },
    { expectedCompanyGenerationId: session.company_generation_id },
  );

// The Admin route must authenticate and consume fresh Password + TOTP verification before calling.
export const manageHostPasskeys = async (
  db: DbClient,
  target: { companyId: string; companyGenerationId: string; hostId: string },
  action: Action,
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
      const grant =
        action === 'issue' ? await issuePasskeyGrant(tx, account) : null;
      if (action === 'revoke') {
        await revokeActorPasskeys(tx, account);
        await revokeActorSessions(tx, account);
      }
      await writeSecurityEvent(tx, {
        companyId: account.companyId,
        companyGenerationId: account.companyGenerationId,
        actorType: 'admin',
        action: 'auth.passkey.' + action,
        outcome: 'success',
        details: { targetActorType: 'host', targetActorId: target.hostId },
      });
      return grant;
    },
    { expectedCompanyGenerationId: target.companyGenerationId },
  );
