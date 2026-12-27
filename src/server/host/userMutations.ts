import { ApiError, hasOwn } from '../http';
import { revokeActorSessions } from '../security/session';
import { revokeActorPasskeys } from '../security/passkeyStore';
import {
  assertLoginNameAvailable,
  assertValidDisplayName,
  assertValidLoginName,
  createDisplayNameKey,
  createLoginKey,
  createLoginNameInsertStatement,
  createLoginNameUpsertStatement,
  deleteLoginNameOwner,
  normalizeDisplayName,
  normalizeLoginName,
} from '../loginNames';
import { createId } from '../id';
import { hashPin, isValidPin } from '../security/pin';
import { sealUserPin } from '../security/seal';
import { assertActiveSessionActor } from '../security/auth';
import { writeSecurityEvent } from '../security/securityEvents';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import { assertNoActiveCompanyWriteLeases } from '../companyWriteLease';
import {
  readRequiredDbBoolean,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import type { DbClient, DbExecutor } from '../db/types';
import type { AuthSessionSnapshot } from '../security/auth';
import type { HostUser } from './users';
import { readActiveCompanyUserCount } from '../companyUsers';
import { getCompanyPlanUserLimit } from '../../utils/companyPlans';
import { readStoredCompanyPlanCode } from '../companyStoredSettings';

const USER_IDENTITY_CONFLICT_MESSAGE =
  'この表示名またはuser名は使用できません。別の値を入力してください。';

const mapUserIdentityConstraintConflict = (error: unknown): ApiError | null => {
  if (error instanceof ApiError) return null;
  const message = String(
    error instanceof Error ? error.message : error || '',
  ).toLowerCase();
  if (!/unique|constraint/u.test(message)) return null;
  if (
    !message.includes('display_name_key') &&
    !message.includes('uq_users_active_company_display_name_key') &&
    !message.includes('login_key')
  )
    return null;
  return new ApiError(
    409,
    USER_IDENTITY_CONFLICT_MESSAGE,
    'user_identity_exists',
  );
};

export const createHostManagedUser = async (
  db: DbClient,
  {
    session,
    companyId,
    input = {},
  }: {
    session: AuthSessionSnapshot;
    companyId: string;
    input?: Record<string, unknown>;
  },
): Promise<HostUser> => {
  const displayName = normalizeDisplayName(
    hasOwn(input, 'displayName') ? input.displayName : '',
  );
  const displayNameKey = createDisplayNameKey(displayName);
  const loginName = normalizeLoginName(
    hasOwn(input, 'loginName') ? input.loginName : '',
  );
  const loginKey = createLoginKey(loginName);
  const pin = String(input.pin || '');

  assertValidDisplayName(displayName);
  assertValidLoginName(loginName);
  if (!isValidPin(pin))
    throw new ApiError(400, '4桁のPINを入力してください', 'invalid_pin');

  const id = createId('user');
  const now = Date.now();
  const pinHash = await hashPin(pin);

  try {
    await runManagementCompanyWriteTransaction(
      db,
      companyId,
      async (tx: DbExecutor) => {
        await assertActiveSessionActor(tx, session);

        const companyPlan = (
          await tx.execute({
            sql: 'SELECT plan_code FROM companies WHERE id=? LIMIT 1',
            args: [companyId],
          })
        ).rows[0];
        if (!companyPlan)
          throw new ApiError(
            409,
            '会社状態が変更されています。再読み込みしてください',
            'company_update_conflict',
          );
        const planCode = readStoredCompanyPlanCode(companyPlan.plan_code);
        const userLimit = getCompanyPlanUserLimit(planCode);
        if (userLimit !== null) {
          const activeUserCount = await readActiveCompanyUserCount(
            tx,
            companyId,
          );
          if (activeUserCount >= userLimit) {
            throw new ApiError(
              409,
              'user数の上限に達したか、会社状態が変更されました',
              'user_create_conflict',
            );
          }
        }

        const displayConflict = (
          await tx.execute({
            sql: 'SELECT id FROM users WHERE company_id=? AND display_name_key=? AND is_active=1 LIMIT 1',
            args: [companyId, displayNameKey],
          })
        ).rows[0];
        if (displayConflict) {
          throw new ApiError(
            409,
            USER_IDENTITY_CONFLICT_MESSAGE,
            'user_identity_exists',
          );
        }
        await assertLoginNameAvailable(tx, loginKey, {
          message: USER_IDENTITY_CONFLICT_MESSAGE,
          code: 'user_identity_exists',
        });

        const insert = await tx.execute({
          sql: `INSERT INTO users (id,company_id,display_name,display_name_key,login_name,pin_hash,pin_sealed,is_active,created_at,updated_at)
              VALUES(?,?,?,?,?,?,?,1,?,?)`,
          args: [
            id,
            companyId,
            displayName,
            displayNameKey,
            loginName,
            pinHash,
            sealUserPin(pin),
            now,
            now,
          ],
        });
        if (insert.rowsAffected !== 1) {
          throw new ApiError(
            409,
            'user数の上限に達したか、会社状態が変更されました',
            'user_create_conflict',
          );
        }

        await tx.execute(
          createLoginNameInsertStatement({
            loginKey,
            actorType: 'user',
            actorId: id,
            companyId,
          }),
        );
        await writeSecurityEvent(tx, {
          companyId,
          companyGenerationId: session.company_generation_id,
          actorType: 'host',
          actorId: session.actor_id,
          action: 'user.create',
          outcome: 'success',
          details: { userId: id },
        });
      },
    );
  } catch (error) {
    throw mapUserIdentityConstraintConflict(error) || error;
  }

  return {
    id,
    companyId,
    displayName,
    loginName,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
};

export const updateHostManagedUser = async (
  db: DbClient,
  {
    session,
    userId,
    input = {},
  }: {
    session: AuthSessionSnapshot;
    userId: string;
    input?: Record<string, unknown>;
  },
): Promise<HostUser> => {
  const companyId = session.company_id;
  const expectedUpdatedAt = input.expectedUpdatedAt;
  if (
    typeof expectedUpdatedAt !== 'number' ||
    !Number.isSafeInteger(expectedUpdatedAt) ||
    expectedUpdatedAt < 0
  ) {
    throw new ApiError(
      400,
      'user更新時刻が不正です。再読み込みしてください',
      'invalid_user_updated_at',
    );
  }
  const pin = hasOwn(input, 'pin') ? String(input.pin || '') : null;
  if (pin !== null && !isValidPin(pin)) {
    throw new ApiError(400, '4桁のPINを入力してください', 'invalid_pin');
  }

  const pinHash = pin === null ? null : await hashPin(pin);
  const pinSealed = pin === null ? null : sealUserPin(pin);
  const now = Date.now();

  try {
    return await runManagementCompanyWriteTransaction(
      db,
      companyId,
      async (tx: DbExecutor) => {
        await assertActiveSessionActor(tx, session);

        const current = (
          await tx.execute({
            sql: `SELECT id,is_active,display_name,login_name,created_at,updated_at
              FROM users WHERE id=? AND company_id=? LIMIT 1`,
            args: [userId, companyId],
          })
        ).rows[0];
        if (!current)
          throw new ApiError(404, 'userが見つかりません', 'user_not_found');
        if (!readRequiredDbBoolean(current.is_active, 'users.is_active')) {
          throw new ApiError(
            409,
            'userの状態が変更されています。再読み込みしてください',
            'user_update_conflict',
          );
        }
        const currentUpdatedAt = readRequiredDbInteger(
          current.updated_at,
          'users.updated_at',
        );
        if (currentUpdatedAt !== expectedUpdatedAt) {
          throw new ApiError(
            409,
            'userの状態が変更されています。再読み込みしてください',
            'user_update_conflict',
          );
        }
        const nextUpdatedAt = Math.max(now, currentUpdatedAt + 1);
        if (pin !== null) {
          await assertNoActiveCompanyWriteLeases(tx, companyId, {
            actorType: 'user',
            actorId: userId,
          });
        }

        const displayName = !hasOwn(input, 'displayName')
          ? readRequiredDbNonEmptyString(
              current.display_name,
              'users.display_name',
            )
          : normalizeDisplayName(input.displayName);
        const loginName = !hasOwn(input, 'loginName')
          ? readRequiredDbNonEmptyString(current.login_name, 'users.login_name')
          : normalizeLoginName(input.loginName);
        const createdAt = readRequiredDbInteger(
          current.created_at,
          'users.created_at',
        );
        const displayNameKey = createDisplayNameKey(displayName);
        const loginKey = createLoginKey(loginName);

        assertValidDisplayName(displayName);
        assertValidLoginName(loginName);

        const displayConflict = (
          await tx.execute({
            sql: 'SELECT id FROM users WHERE company_id=? AND display_name_key=? AND is_active=1 AND id<>? LIMIT 1',
            args: [companyId, displayNameKey, userId],
          })
        ).rows[0];
        if (displayConflict) {
          throw new ApiError(
            409,
            USER_IDENTITY_CONFLICT_MESSAGE,
            'user_identity_exists',
          );
        }
        await assertLoginNameAvailable(tx, loginKey, {
          actorType: 'user',
          actorId: userId,
          message: USER_IDENTITY_CONFLICT_MESSAGE,
          code: 'user_identity_exists',
        });

        const result =
          pin === null
            ? await tx.execute({
                sql: 'UPDATE users SET display_name=?,display_name_key=?,login_name=?,updated_at=MAX(?, updated_at + 1) WHERE id=? AND company_id=? AND is_active=1 AND updated_at=?',
                args: [
                  displayName,
                  displayNameKey,
                  loginName,
                  now,
                  userId,
                  companyId,
                  expectedUpdatedAt,
                ],
              })
            : await tx.execute({
                sql: 'UPDATE users SET display_name=?,display_name_key=?,login_name=?,pin_hash=?,pin_sealed=?,updated_at=MAX(?, updated_at + 1) WHERE id=? AND company_id=? AND is_active=1 AND updated_at=?',
                args: [
                  displayName,
                  displayNameKey,
                  loginName,
                  pinHash,
                  pinSealed,
                  now,
                  userId,
                  companyId,
                  expectedUpdatedAt,
                ],
              });
        if (result.rowsAffected !== 1) {
          throw new ApiError(
            409,
            'userの状態が変更されています。再読み込みしてください',
            'user_update_conflict',
          );
        }

        if (pin !== null) {
          await revokeActorPasskeys(tx, {
            companyId,
            actorType: 'user',
            actorId: userId,
          });
          await revokeActorSessions(tx, {
            companyId,
            actorType: 'user',
            actorId: userId,
            now,
          });
          await writeSecurityEvent(tx, {
            companyId,
            companyGenerationId: session.company_generation_id,
            actorType: 'host',
            actorId: session.actor_id,
            action: 'user.pin.update',
            outcome: 'success',
            details: { userId },
          });
        }

        await tx.execute(
          createLoginNameUpsertStatement({
            loginKey,
            actorType: 'user',
            actorId: userId,
            companyId,
          }),
        );

        return {
          id: userId,
          companyId,
          displayName,
          loginName,
          isActive: true as const,
          createdAt,
          updatedAt: nextUpdatedAt,
        };
      },
    );
  } catch (error) {
    throw mapUserIdentityConstraintConflict(error) || error;
  }
};

export const deactivateHostManagedUser = async (
  db: DbClient,
  { session, userId }: { session: AuthSessionSnapshot; userId: string },
): Promise<{ deactivated: true; userId: string }> => {
  const companyId = session.company_id;
  const now = Date.now();

  await runManagementCompanyWriteTransaction(
    db,
    companyId,
    async (tx: DbExecutor) => {
      await assertActiveSessionActor(tx, session);

      const current = (
        await tx.execute({
          sql: 'SELECT id,is_active FROM users WHERE id=? AND company_id=? LIMIT 1',
          args: [userId, companyId],
        })
      ).rows[0];
      if (
        !current ||
        !readRequiredDbBoolean(current.is_active, 'users.is_active')
      ) {
        throw new ApiError(404, 'userが見つかりません', 'user_not_found');
      }

      await assertNoActiveCompanyWriteLeases(tx, companyId, {
        actorType: 'user',
        actorId: userId,
      });
      const result = await tx.execute({
        sql: 'UPDATE users SET is_active=0,pin_hash=NULL,pin_sealed=NULL,updated_at=? WHERE id=? AND company_id=? AND is_active=1',
        args: [now, userId, companyId],
      });
      if (result.rowsAffected !== 1) {
        throw new ApiError(
          409,
          'userを利用停止できませんでした。再読み込みしてからやり直してください',
          'user_deactivate_conflict',
        );
      }

      await revokeActorPasskeys(tx, {
        companyId,
        actorType: 'user',
        actorId: userId,
      });
      await revokeActorSessions(tx, {
        companyId,
        actorType: 'user',
        actorId: userId,
        now,
      });
      await deleteLoginNameOwner(tx, {
        actorType: 'user',
        actorId: userId,
      });
      await writeSecurityEvent(tx, {
        companyId,
        companyGenerationId: session.company_generation_id,
        actorType: 'host',
        actorId: session.actor_id,
        action: 'user.deactivate',
        outcome: 'success',
        details: { userId },
      });
    },
  );

  return { deactivated: true, userId };
};
