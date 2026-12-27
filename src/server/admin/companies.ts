import { runBestEffort } from '../bestEffort';
import { revokeActorSessions } from '../security/session';
import { revokeActorPasskeys } from '../security/passkeyStore';
import { ApiError, hasOwn } from '../http';
import type { DbClient, DbExecutor } from '../db/types';
import { readRequiredDbBoolean } from '../db/rowValues';
import { createId } from '../id';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import {
  assertValidCompanyGenerationId,
  readRequiredCompanyGenerationId,
} from '../companyGeneration';
import { hashPin } from '../security/pin';
import {
  assertLoginNameAvailable,
  createLoginNameInsertStatement,
  createLoginNameUpsertStatement,
  deleteLoginNameOwner,
} from '../loginNames';
import { toUnknownRecord } from '../../utils/unknownRecord';
import {
  createActiveHostInsertStatement,
  hasActiveHostDisplayNameConflict,
  updateActiveHostIdentity,
} from '../hostIdentity';
import { getCompanyPlanFeatureDefaults } from '../../utils/companyPlans';
import {
  assertValidCompanyId,
  assertValidCompanyName,
  normalizeCompanyId,
} from '../companyInput';
import {
  normalizeCompanyClosingDay,
  normalizeCompanyOvertimeStartTime,
  normalizeCompanySettingEnabled,
  normalizeCompanyTimeRoundingMinutes,
  normalizeStrictCompanyPlanCode,
} from '../companySettingsNormalization';
import { assertNoActiveCompanyWriteLeases } from '../companyWriteLease';
import { createOvertimePolicyUpsertStatement } from '../overtimePolicies';
import { readAdminCompanySensitiveHostMutations } from './companyMutationInput';
import {
  assertValidBillingEmail,
  isDatabaseConstraintConflict,
  normalizeProvisionedBy,
  normalizeStatus,
  readSettingsObject,
  toCompanyConstraintConflictError,
  validateInternalCompanySettingsInput,
} from './companyInput';
import {
  assertNoDuplicateHostInputsInRequest,
  assertValidHostInput,
  createHostInsertStatementsForCompany,
  normalizeCreateHostInputs,
  normalizeUpdateHostInputs,
} from './companyHosts';
import type { NormalizedHost } from './companyHosts';
import {
  cleanupCompanyDatabaseAfterFailure,
  createCompanyDatabaseInsertStatement,
  provisionSafeCompanyDatabase,
} from './companyDatabaseProvisioning';
import type {
  ProvisionCompanyDatabaseFn,
  ProvisionedCompanyDatabase,
} from './companyDatabaseProvisioning';
import { createDeleteCompanyDatabaseCleanupStatement } from './companyDatabaseCleanup';
import {
  findCompanyByBillingEmail,
  listAdminCompanies,
  readCompanyAdminDetail,
  readCompanyAdminDetailSnapshot,
} from './companyReadModels';
import type {
  CompanyAdminDetail,
  CompanyAdminDetailWithGeneration,
} from './companyReadModels';
import {
  buildCompanySettingsUpdate,
  throwUserLimitExceededIfNeeded,
} from './companySettingsMutations';
import { recordAdminCompanyMutationEvents } from './companyMutationSupport';
import type {
  AdminEventContext,
  OperationContext,
} from './companyMutationSupport';

export type { OperationContext } from './companyMutationSupport';
export {
  updateCompanyBillingEmail,
  updateCompanySettings,
} from './companySettingsMutations';
export {
  deleteCompanyFromAdmin,
  reactivateCompany,
  replaceCompanyFromInternal,
  suspendCompany,
  validateCompanyReplacementFromInternal,
} from './companyLifecycle';

export {
  findCompanyByBillingEmail,
  listAdminCompanies,
  readAdminCompanySensitiveHostMutations,
  readCompanyAdminDetail,
};
type InputRecord = Record<string, unknown>;
type PreparedHost = NormalizedHost & { pinHash: string | null };
type SensitiveMutation = {
  action: 'host.deactivate' | 'host.pin.update';
  hostId: string;
};
const assertNoDuplicateHostTargetsInRequest = (
  hosts: readonly NormalizedHost[],
): void => {
  const hostIds = new Set<string>();
  for (const host of hosts) {
    if (!host.id) continue;
    if (hostIds.has(host.id)) {
      throw new ApiError(
        409,
        '同じhostが複数回指定されています',
        'duplicate_host_target_in_request',
      );
    }
    hostIds.add(host.id);
  }
};
type CreateCompanyOptions = {
  provisionedBy?: unknown;
  operationContext?: OperationContext | null;
  adminEventContext?: AdminEventContext | null;
  provisionCompanyDatabaseForCreate?: ProvisionCompanyDatabaseFn;
};
type UpdateCompanyOptions = {
  adminEventContext: AdminEventContext;
};
export const validateCompanyCreateFromInternal = async (
  db: DbExecutor,
  input: InputRecord = {},
) => {
  await assertManagementSchemaReady(db);
  const companyId = normalizeCompanyId(input.companyId);
  assertValidCompanyId(companyId);
  const name = assertValidCompanyName(input.companyName);
  const billingEmail = assertValidBillingEmail(input.billingEmail, {
    required: true,
  });
  const { planCode } = validateInternalCompanySettingsInput(input);
  const hostInputs = normalizeCreateHostInputs({
    hosts: [input.initialHost || {}],
  });
  if (!hostInputs.length)
    throw new ApiError(400, 'hostを1人以上入力してください', 'host_required');
  assertNoDuplicateHostInputsInRequest(hostInputs);

  const existingCompany = await db.execute({
    sql: 'SELECT id FROM companies WHERE id = ? LIMIT 1',
    args: [companyId],
  });
  if (existingCompany.rows[0])
    throw new ApiError(
      409,
      'この会社IDは既に使われています',
      'company_id_exists',
    );

  const existingEmail = await db.execute({
    sql: 'SELECT id, status FROM companies WHERE billing_email = ? LIMIT 1',
    args: [billingEmail],
  });
  if (existingEmail.rows[0])
    throw new ApiError(
      409,
      'このメールアドレスは既にTNA会社に紐づいています',
      'billing_email_exists',
    );

  for (const host of hostInputs) {
    assertValidHostInput(host);
    await assertLoginNameAvailable(db, host.loginKey);
  }

  return {
    companyId,
    companyName: name,
    billingEmail,
    planCode,
  };
};

export const createCompanyFromAdmin = async (
  db: DbClient,
  input: InputRecord,
  {
    provisionedBy = 'admin',
    operationContext = null,
    adminEventContext = null,
    provisionCompanyDatabaseForCreate = provisionSafeCompanyDatabase,
  }: CreateCompanyOptions = {},
) => {
  await assertManagementSchemaReady(db);
  const companyId = normalizeCompanyId(input.companyId);
  assertValidCompanyId(companyId);
  const name = assertValidCompanyName(input.name);
  const billingEmail = assertValidBillingEmail(input.billingEmail, {
    required: provisionedBy === 'internal_api',
  });
  const hostInputs = normalizeCreateHostInputs(input);
  const planCode =
    input.planCode === undefined
      ? 'small'
      : normalizeStrictCompanyPlanCode(input.planCode);
  const defaults = getCompanyPlanFeatureDefaults(planCode);
  const closingDayEnabled = normalizeCompanySettingEnabled(
    input.closingDayEnabled,
    defaults.closingDayEnabled,
  );
  const closingDay = closingDayEnabled
    ? normalizeCompanyClosingDay(input.closingDay)
    : null;
  const timeRoundingEnabled = normalizeCompanySettingEnabled(
    input.timeRoundingEnabled,
    defaults.timeRoundingEnabled,
  );
  const timeRoundingMinutes = timeRoundingEnabled
    ? normalizeCompanyTimeRoundingMinutes(input.timeRoundingMinutes)
    : 1;
  const overtimeEnabled = normalizeCompanySettingEnabled(
    input.overtimeEnabled,
    defaults.overtimeEnabled,
  );
  const overtimeStartTime = normalizeCompanyOvertimeStartTime(
    input.overtimeStartTime,
  );
  const status = hasOwn(input, 'status')
    ? normalizeStatus(input.status, { defaultOnMissing: false })
    : 'active';
  const source = normalizeProvisionedBy(provisionedBy);
  if (!hostInputs.length)
    throw new ApiError(400, 'hostを1人以上入力してください', 'host_required');
  assertNoDuplicateHostInputsInRequest(hostInputs);

  const existingCompany = await db.execute({
    sql: 'SELECT id FROM companies WHERE id = ? LIMIT 1',
    args: [companyId],
  });
  if (existingCompany.rows[0])
    throw new ApiError(
      409,
      'この会社IDは既に使われています',
      'company_id_exists',
    );

  if (billingEmail) {
    const existingEmail = await db.execute({
      sql: 'SELECT id, status FROM companies WHERE billing_email = ? LIMIT 1',
      args: [billingEmail],
    });
    if (existingEmail.rows[0])
      throw new ApiError(
        409,
        'このメールアドレスは既にTNA会社に紐づいています',
        'billing_email_exists',
      );
  }

  for (const host of hostInputs) {
    assertValidHostInput(host);
    await assertLoginNameAvailable(db, host.loginKey);
  }

  let provisionedDb: ProvisionedCompanyDatabase | null = null;
  let createdTursoDbName: string | null = null;
  let createdCompanySnapshot: CompanyAdminDetail | null = null;
  let managementCommitMayHaveSucceeded = false;
  try {
    provisionedDb = await provisionCompanyDatabaseForCreate({
      db,
      companyId,
      operation: 'company.create.rollback',
    });
    createdTursoDbName = provisionedDb.createdTursoDbName;

    const now = Date.now();
    const hostStatements = await createHostInsertStatementsForCompany({
      companyId,
      hosts: hostInputs,
      now,
    });
    const statements = [
      {
        sql: `INSERT INTO companies (id, name, billing_email, status, plan_code, closing_day_enabled, closing_day, time_rounding_enabled, time_rounding_minutes, overtime_enabled, provisioned_by, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          companyId,
          name,
          billingEmail || null,
          status,
          planCode,
          closingDayEnabled,
          closingDay,
          timeRoundingEnabled,
          timeRoundingMinutes,
          overtimeEnabled,
          source,
          now,
          now,
        ],
      },
      createOvertimePolicyUpsertStatement({
        companyId,
        overtimeEnabled,
        overtimeStartTime,
      }),
      ...hostStatements,
      createCompanyDatabaseInsertStatement({
        companyId,
        database: provisionedDb,
        now,
      }),
      createDeleteCompanyDatabaseCleanupStatement({
        operation: 'company.create.rollback',
        dbName: provisionedDb.dbName,
      }),
    ];
    const tx = await db.transaction('write');
    let committed = false;
    try {
      const freshCompany = await tx.execute({
        sql: 'SELECT id FROM companies WHERE id = ? LIMIT 1',
        args: [companyId],
      });
      if (freshCompany.rows[0])
        throw new ApiError(
          409,
          'この会社IDは既に使われています',
          'company_id_exists',
        );
      if (billingEmail) {
        const freshEmail = await tx.execute({
          sql: 'SELECT id FROM companies WHERE billing_email = ? LIMIT 1',
          args: [billingEmail],
        });
        if (freshEmail.rows[0])
          throw new ApiError(
            409,
            'このメールアドレスは既にTNA会社に紐づいています',
            'billing_email_exists',
          );
      }
      for (const host of hostInputs) {
        await assertLoginNameAvailable(tx, host.loginKey, {
          message: 'このhost user名は既に使われています',
          code: 'login_name_exists',
        });
      }
      for (const statement of statements) await tx.execute(statement);
      if (operationContext) {
        operationContext.setCompanyGenerationId(
          await readRequiredCompanyGenerationId(tx, companyId),
        );
        await tx.execute(
          operationContext.createAppliedCheckpointStatement({ companyId, now }),
        );
        await tx.execute(
          operationContext.createSecurityEventStatement({ companyId, now }),
        );
      }
      createdCompanySnapshot = await readCompanyAdminDetailSnapshot(
        tx,
        companyId,
        {
          includeInternalGeneration: Boolean(operationContext),
        },
      );
      await recordAdminCompanyMutationEvents(tx, adminEventContext, {
        audit: {
          action: 'company.create',
          targetType: 'company',
          targetId: companyId,
          after: createdCompanySnapshot,
          createdAt: now,
        },
        securityEvents: [
          {
            companyId,
            action: 'company.create',
            outcome: 'success',
            createdAt: now,
          },
        ],
      });
      // The remote COMMIT may succeed even if its response is lost.
      // Once COMMIT is attempted, keep rollback cleanup durable instead of
      // eagerly deleting a provider DB whose mapping may already be committed.
      managementCommitMayHaveSucceeded = true;
      await tx.commit();
      committed = true;
    } finally {
      if (!committed) {
        await runBestEffort(
          'transaction_rollback_failed',
          () => tx.rollback(),
          { source: 'src/server/admin/companies.ts' },
        );
      }
      tx.close();
    }
  } catch (error) {
    if (createdTursoDbName && !managementCommitMayHaveSucceeded) {
      await cleanupCompanyDatabaseAfterFailure(db, {
        companyId,
        operation: 'company.create.rollback',
        dbName: createdTursoDbName,
      });
    }
    if (isDatabaseConstraintConflict(error))
      throw toCompanyConstraintConflictError(error);
    throw error;
  }

  if (!createdCompanySnapshot) {
    throw new Error(
      'Company create result invariant violation: created snapshot is required',
    );
  }
  return createdCompanySnapshot;
};

export const createCompanyFromInternal = async (
  db: DbClient,
  input: InputRecord = {},
  {
    operationContext = null,
  }: { operationContext?: OperationContext | null } = {},
) => {
  const settings = readSettingsObject(input);
  const initialHost = input.initialHost || {};
  return createCompanyFromAdmin(
    db,
    {
      companyId: input.companyId,
      name: input.companyName,
      status: 'active',
      billingEmail: input.billingEmail,
      planCode: settings.planCode,
      closingDayEnabled: settings.closingDayEnabled,
      closingDay: settings.closingDay,
      timeRoundingEnabled: settings.timeRoundingEnabled,
      timeRoundingMinutes: settings.timeRoundingMinutes,
      overtimeEnabled: settings.overtimeEnabled,
      overtimeStartTime: settings.overtimeStartTime,
      hosts: [initialHost],
    },
    { provisionedBy: 'internal_api', operationContext },
  );
};

export const updateCompanyFromAdmin = async (
  db: DbClient,
  companyId: string,
  input: unknown,
  { adminEventContext }: UpdateCompanyOptions,
) => {
  await assertManagementSchemaReady(db);
  const canonicalInput = toUnknownRecord(input);
  const expectedGenerationId = assertValidCompanyGenerationId(
    canonicalInput.expectedCompanyGenerationId,
  );
  const now = Date.now();
  let before: CompanyAdminDetailWithGeneration | null = null;
  let after: CompanyAdminDetailWithGeneration | null = null;
  let settingsUserLimit: number | null = null;
  const sensitiveMutations: SensitiveMutation[] = [];

  try {
    const result = await runManagementCompanyWriteTransaction(
      db,
      companyId,
      async (tx) => {
        await assertNoActiveCompanyWriteLeases(tx, companyId);
        before = await readCompanyAdminDetailSnapshot(tx, companyId, {
          includeInternalGeneration: true,
        });

        const hostInputs = normalizeUpdateHostInputs(canonicalInput);
        assertNoDuplicateHostTargetsInRequest(hostInputs);
        assertNoDuplicateHostInputsInRequest(
          hostInputs.filter((host) => !host.deactivate),
        );
        const preparedHosts: PreparedHost[] = [];
        for (const host of hostInputs) {
          if (!host.deactivate)
            assertValidHostInput(host, { requirePin: !host.id });
          preparedHosts.push({
            ...host,
            pinHash:
              !host.deactivate && host.pin ? await hashPin(host.pin) : null,
          });
        }

        const settingsUpdate = buildCompanySettingsUpdate({
          before,
          input: canonicalInput,
          now,
          partial: false,
        });
        settingsUserLimit = settingsUpdate.userLimit;
        const settingsResult = await tx.execute(settingsUpdate.statement);
        if (settingsResult.rowsAffected !== 1) return settingsResult;

        for (const host of preparedHosts) {
          if (host.id) {
            const current = (
              await tx.execute({
                sql: 'SELECT is_active FROM hosts WHERE id=? AND company_id=? LIMIT 1',
                args: [host.id, companyId],
              })
            ).rows[0];
            if (!current)
              throw new ApiError(
                409,
                '指定されたhostの状態が変更されています',
                'host_update_conflict',
              );
            const currentIsActive = readRequiredDbBoolean(
              current.is_active,
              'hosts.is_active',
            );

            if (host.deactivate) {
              if (!currentIsActive) continue;
              await assertNoActiveCompanyWriteLeases(tx, companyId, {
                actorType: 'host',
                actorId: host.id,
              });
              const deactivated = await tx.execute({
                sql: `UPDATE hosts
                    SET is_active=0,pin_hash=NULL,updated_at=?
                    WHERE id=? AND company_id=? AND is_active=1
                      AND (SELECT COUNT(*) FROM hosts WHERE company_id=? AND is_active=1) > 1`,
                args: [now, host.id, companyId, companyId],
              });
              if (deactivated.rowsAffected !== 1)
                throw new ApiError(
                  409,
                  '最後のactive hostは利用停止できません。先に新しいhostを追加してください',
                  'last_active_host_required',
                );
              await revokeActorPasskeys(tx, {
                companyId,
                actorType: 'host',
                actorId: host.id,
              });
              await revokeActorSessions(tx, {
                companyId,
                actorType: 'host',
                actorId: host.id,
                now,
              });
              await deleteLoginNameOwner(tx, {
                actorType: 'host',
                actorId: host.id,
              });
              sensitiveMutations.push({
                action: 'host.deactivate',
                hostId: host.id,
              });
              continue;
            }

            if (!currentIsActive)
              throw new ApiError(
                409,
                '利用停止済みhostは再有効化・編集できません。新しいhostを追加してください',
                'host_inactive',
              );
            const displayConflict = await hasActiveHostDisplayNameConflict(tx, {
              companyId,
              displayNameKey: host.displayNameKey,
              hostId: host.id,
            });
            await assertLoginNameAvailable(tx, host.loginKey, {
              actorType: 'host',
              actorId: host.id,
              message: 'このhost表示名またはuser名は既に使われています',
              code: 'host_identity_exists',
            });
            if (displayConflict)
              throw new ApiError(
                409,
                'このhost表示名またはuser名は既に使われています',
                'host_identity_exists',
              );
            const updated = await updateActiveHostIdentity(tx, {
              companyId,
              hostId: host.id,
              displayName: host.displayName,
              displayNameKey: host.displayNameKey,
              loginName: host.loginName,
              pinHash: host.pinHash || null,
              now,
            });
            if (!updated)
              throw new ApiError(
                409,
                'hostの状態が変更されています。再読み込みしてください',
                'host_update_conflict',
              );
            await tx.execute(
              createLoginNameUpsertStatement({
                loginKey: host.loginKey,
                actorType: 'host',
                actorId: host.id,
                companyId,
              }),
            );
            if (host.pinHash) {
              await revokeActorSessions(tx, {
                companyId,
                actorType: 'host',
                actorId: host.id,
                now,
              });
              sensitiveMutations.push({
                action: 'host.pin.update',
                hostId: host.id,
              });
            }
          } else {
            const displayConflict = await hasActiveHostDisplayNameConflict(tx, {
              companyId,
              displayNameKey: host.displayNameKey,
            });
            await assertLoginNameAvailable(tx, host.loginKey, {
              message: 'このhost表示名またはuser名は既に使われています',
              code: 'host_identity_exists',
            });
            if (displayConflict)
              throw new ApiError(
                409,
                'このhost表示名またはuser名は既に使われています',
                'host_identity_exists',
              );
            const hostId = createId('host');
            await tx.execute(
              createActiveHostInsertStatement({
                hostId,
                companyId,
                displayName: host.displayName,
                displayNameKey: host.displayNameKey,
                loginName: host.loginName,
                pinHash: host.pinHash,
                now,
              }),
            );
            await tx.execute(
              createLoginNameInsertStatement({
                loginKey: host.loginKey,
                actorType: 'host',
                actorId: hostId,
                companyId,
              }),
            );
            if (host.pinHash)
              sensitiveMutations.push({ action: 'host.pin.update', hostId });
          }
        }

        after = await readCompanyAdminDetailSnapshot(tx, companyId, {
          includeInternalGeneration: true,
        });
        await recordAdminCompanyMutationEvents(tx, adminEventContext, {
          audit: {
            action: 'company.update',
            targetType: 'company',
            targetId: companyId,
            before,
            after,
            createdAt: now,
          },
          securityEvents: sensitiveMutations.map((mutation) => ({
            companyId,
            action: mutation.action,
            outcome: 'success',
            details: { hostId: mutation.hostId },
            createdAt: now,
          })),
        });
        return settingsResult;
      },
      { expectedCompanyGenerationId: expectedGenerationId },
    );
    if (result.rowsAffected !== 1) {
      await throwUserLimitExceededIfNeeded(db, {
        companyId,
        userLimit: settingsUserLimit,
      });
      throw new ApiError(
        409,
        '会社設定を更新できませんでした。再読み込みしてからやり直してください',
        'company_update_conflict',
      );
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (isDatabaseConstraintConflict(error))
      throw toCompanyConstraintConflictError(error);
    throw error;
  }
  if (!after)
    throw new ApiError(
      500,
      '会社更新結果を確認できませんでした',
      'company_update_result_missing',
    );
  return after;
};
