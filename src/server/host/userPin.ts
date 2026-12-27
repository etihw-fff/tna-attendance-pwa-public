import { ApiError } from '../http';
import type { DbClient } from '../db/types';
import type { AuthSessionSnapshot } from '../security/auth';
import { assertSessionSnapshotCurrent } from '../security/sessionSnapshot';
import { writeSecurityEvent } from '../security/securityEvents';
import { runBestEffort } from '../bestEffort';
import { readVisiblePin } from './users';

export const revealHostManagedUserPin = async (
  db: DbClient,
  session: AuthSessionSnapshot,
  userId: string,
): Promise<string> => {
  const tx = await db.transaction('write');
  let committed = false;
  try {
    await assertSessionSnapshotCurrent(tx, session);
    const row = (
      await tx.execute({
        sql: `SELECT id, company_id, pin_sealed, is_active
              FROM users
              WHERE id = ? AND company_id = ? AND is_active = 1
              LIMIT 1`,
        args: [userId, session.company_id],
      })
    ).rows[0];
    if (!row) {
      throw new ApiError(404, 'userが見つかりません', 'user_not_found');
    }
    const pin = readVisiblePin(row);
    if (!pin) {
      throw new ApiError(
        409,
        'PINを表示できません。PINを再設定してください',
        'pin_unavailable',
      );
    }
    await writeSecurityEvent(tx, {
      companyId: session.company_id,
      companyGenerationId: session.company_generation_id,
      actorType: 'host',
      actorId: session.actor_id,
      action: 'user.pin.reveal',
      outcome: 'success',
      details: { userId },
    });
    await tx.commit();
    committed = true;
    return pin;
  } finally {
    if (!committed) {
      await runBestEffort('host_pin_reveal_transaction_rollback_failed', () =>
        tx.rollback(),
      );
    }
    tx.close();
  }
};
