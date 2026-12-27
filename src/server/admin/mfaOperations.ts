import { runBestEffort } from '../bestEffort';
import type { DbClient, DbExecutor } from '../db/types';
import { writeAdminSecurityEvent } from '../security/securityEvents';
import { assertAdminSessionCurrent, type AdminSessionRow } from './auth';
import { replaceRecoveryCodes, resetAdminMfa } from './mfa';
import {
  assertAdminOperationVerificationCurrent,
  type AdminOperationVerificationSnapshot,
} from './stepUp';

const runAdminMfaTransaction = async <T>(
  db: DbClient,
  rollbackEvent: string,
  operation: (tx: DbExecutor) => Promise<T>,
): Promise<T> => {
  const tx = await db.transaction('write');
  let committed = false;
  try {
    const result = await operation(tx);
    await tx.commit();
    committed = true;
    return result;
  } finally {
    if (!committed) {
      await runBestEffort(rollbackEvent, () => tx.rollback());
    }
    tx.close();
  }
};

const assertOperationStillCurrent = async (
  tx: DbExecutor,
  session: AdminSessionRow,
  verification: AdminOperationVerificationSnapshot,
): Promise<void> => {
  await assertAdminSessionCurrent(tx, session);
  await assertAdminOperationVerificationCurrent(tx, verification);
};

export const reissueAdminRecoveryCodes = async (
  db: DbClient,
  session: AdminSessionRow,
  verification: AdminOperationVerificationSnapshot,
): Promise<string[]> =>
  runAdminMfaTransaction(
    db,
    'admin_mfa_recovery_codes_transaction_rollback_failed',
    async (tx) => {
      await assertOperationStillCurrent(tx, session, verification);
      const codes = await replaceRecoveryCodes(tx);
      await writeAdminSecurityEvent(tx, {
        sessionId: session.id,
        action: 'admin.mfa.recovery_codes.reissue',
        outcome: 'success',
      });
      return codes;
    },
  );

export const resetVerifiedAdminMfa = async (
  db: DbClient,
  session: AdminSessionRow,
  verification: AdminOperationVerificationSnapshot,
): Promise<void> =>
  runAdminMfaTransaction(
    db,
    'admin_mfa_reset_transaction_rollback_failed',
    async (tx) => {
      await assertOperationStillCurrent(tx, session, verification);
      await writeAdminSecurityEvent(tx, {
        sessionId: session.id,
        action: 'admin.mfa.reset',
        outcome: 'success',
      });
      await resetAdminMfa(tx);
    },
  );
