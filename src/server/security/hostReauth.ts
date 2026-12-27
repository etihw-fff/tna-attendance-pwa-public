import { ApiError } from '../http';
import type { DbClient } from '../db/types';
import { readRequiredDbNonEmptyString } from '../db/rowValues';
import type { AuthSessionSnapshot } from './auth';
import { hashPin, isLegacyPinHash, verifyPin } from './pin';
import {
  assertHostReauthRateLimit,
  clearHostReauthFailures,
  recordHostReauthFailure,
} from './loginRateLimit';
import {
  writeSecurityEvent,
  writeSecurityEventBestEffort,
} from './securityEvents';
import { assertSessionSnapshotCurrent } from './sessionSnapshot';
import { runBestEffort } from '../bestEffort';

export const reauthenticateHostSession = async (
  db: DbClient,
  session: AuthSessionSnapshot,
  pin: string,
): Promise<void> => {
  await assertHostReauthRateLimit(db, { session });
  const host = (
    await db.execute({
      sql: 'SELECT pin_hash FROM hosts WHERE id=? AND company_id=? AND is_active=1 LIMIT 1',
      args: [session.actor_id, session.company_id],
    })
  ).rows[0];
  const hostPinHash = host
    ? readRequiredDbNonEmptyString(host.pin_hash, 'hosts.pin_hash')
    : null;
  if (!hostPinHash || !(await verifyPin(pin, hostPinHash))) {
    await assertSessionSnapshotCurrent(db, session);
    await recordHostReauthFailure(db, { session });
    await writeSecurityEventBestEffort(db, {
      companyId: session.company_id,
      companyGenerationId: session.company_generation_id,
      actorType: session.actor_type,
      actorId: session.actor_id,
      action: 'auth.reauth',
      outcome: 'failure',
    });
    throw new ApiError(401, 'host PINが違います', 'host_reauth_failed');
  }

  const now = Date.now();
  const tx = await db.transaction('write');
  let committed = false;
  try {
    await assertSessionSnapshotCurrent(tx, session, { now });
    const currentHost = (
      await tx.execute({
        sql: 'SELECT pin_hash FROM hosts WHERE id=? AND company_id=? LIMIT 1',
        args: [session.actor_id, session.company_id],
      })
    ).rows[0];
    if (!currentHost) {
      throw new ApiError(
        409,
        '認証情報または会社状態が変更されました。再ログインしてください',
        'host_reauth_state_changed',
      );
    }
    const currentPinHash = readRequiredDbNonEmptyString(
      currentHost.pin_hash,
      'hosts.pin_hash',
    );
    if (currentPinHash !== hostPinHash) {
      throw new ApiError(
        409,
        '認証情報または会社状態が変更されました。再ログインしてください',
        'host_reauth_state_changed',
      );
    }
    if (isLegacyPinHash(currentPinHash)) {
      const upgradedPinHash = await hashPin(pin);
      const upgraded = await tx.execute({
        sql: 'UPDATE hosts SET pin_hash=? WHERE id=? AND company_id=? AND pin_hash=?',
        args: [
          upgradedPinHash,
          session.actor_id,
          session.company_id,
          currentPinHash,
        ],
      });
      if (upgraded.rowsAffected !== 1) {
        throw new ApiError(
          409,
          '認証情報または会社状態が変更されました。再ログインしてください',
          'host_reauth_state_changed',
        );
      }
    }
    const changed = await tx.execute({
      sql: 'UPDATE sessions SET reauthenticated_at=? WHERE id=? AND revoked_at IS NULL',
      args: [now, session.id],
    });
    if (changed.rowsAffected !== 1) {
      throw new ApiError(
        409,
        'Session状態が変更されました。再ログインしてください',
        'host_reauth_state_changed',
      );
    }
    await writeSecurityEvent(tx, {
      companyId: session.company_id,
      companyGenerationId: session.company_generation_id,
      actorType: session.actor_type,
      actorId: session.actor_id,
      action: 'auth.reauth',
      outcome: 'success',
    });
    await tx.commit();
    committed = true;
  } finally {
    if (!committed) {
      await runBestEffort('host_reauth_transaction_rollback_failed', () =>
        tx.rollback(),
      );
    }
    tx.close();
  }
  await clearHostReauthFailures(db, { session }).catch((error) => {
    console.error(
      JSON.stringify({
        event: 'host_reauth_rate_limit_clear_failed',
        companyId: session.company_id,
        hostId: session.actor_id,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  });
};
