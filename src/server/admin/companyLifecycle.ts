import { ApiError } from '../http';
import type { DbClient } from '../db/types';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { readRequiredDbNonEmptyString } from '../db/rowValues';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import {
  assertValidCompanyGenerationId,
  normalizeCompanyGenerationId,
} from '../companyGeneration';
import { hashPin, isValidPin } from '../security/pin';
import { revokeCompanySessions } from '../security/session';
import { revokeActorPasskeys } from '../security/passkeyStore';
import { assertNoActiveCompanyWriteLeases } from '../companyWriteLease';
import { normalizeReason } from './companyInput';
import { readCompanyAdminDetailSnapshot } from './companyReadModels';
import type { CompanyAdminDetailWithGeneration } from './companyReadModels';
import { recordAdminCompanyMutationEvents } from './companyMutationSupport';
import type {
  AdminEventContext,
  OperationContext,
} from './companyMutationSupport';

export { deleteCompanyFromAdmin } from './companyDeletion';
export {
  replaceCompanyFromInternal,
  validateCompanyReplacementFromInternal,
} from './companyReplacement';

type StatusCompanyOptions = {
  reason?: unknown;
  operationContext?: OperationContext | null;
  adminEventContext?: AdminEventContext | null;
  expectedCompanyGenerationId?: unknown;
  requireExpectedCompanyGenerationId?: boolean;
};

type ReactivateCompanyOptions = StatusCompanyOptions & { hostPin?: unknown };

export const suspendCompany = async (
  db: DbClient,
  companyId: string,
  {
    reason = 'manual_suspend',
    operationContext = null,
    adminEventContext = null,
    expectedCompanyGenerationId = '',
    requireExpectedCompanyGenerationId = false,
  }: StatusCompanyOptions = {},
) => {
  await assertManagementSchemaReady(db);
  const rawExpectedGenerationId =
    operationContext?.companyGenerationId || expectedCompanyGenerationId;
  const expectedGenerationId = requireExpectedCompanyGenerationId
    ? assertValidCompanyGenerationId(rawExpectedGenerationId)
    : normalizeCompanyGenerationId(rawExpectedGenerationId);
  const now = Date.now();
  const suspendedReason = normalizeReason(reason, 'manual_suspend');
  let before: CompanyAdminDetailWithGeneration | null = null;
  let after: CompanyAdminDetailWithGeneration | null = null;
  await runManagementCompanyWriteTransaction(
    db,
    companyId,
    async (tx) => {
      await assertNoActiveCompanyWriteLeases(tx, companyId);
      before = await readCompanyAdminDetailSnapshot(tx, companyId, {
        includeInternalGeneration: true,
      });
      const changed = await tx.execute({
        sql: `UPDATE companies SET status='inactive',suspended_reason=?,suspended_at=?,updated_at=? WHERE id=? AND status='active'`,
        args: [suspendedReason, now, now, companyId],
      });
      if (changed.rowsAffected !== 1)
        throw new ApiError(
          409,
          '会社状態が変更されています。再読み込みしてください',
          'company_suspend_conflict',
        );
      await revokeCompanySessions(tx, { companyId, now });
      if (operationContext) {
        await tx.execute(
          operationContext.createAppliedCheckpointStatement({ companyId, now }),
        );
        await tx.execute(
          operationContext.createSecurityEventStatement({ companyId, now }),
        );
      }
      after = await readCompanyAdminDetailSnapshot(tx, companyId, {
        includeInternalGeneration: true,
      });
      await recordAdminCompanyMutationEvents(tx, adminEventContext, {
        audit: {
          action: 'company.suspend',
          targetType: 'company',
          targetId: companyId,
          before,
          after: { ...after, reason: suspendedReason },
          createdAt: now,
        },
        securityEvents: [
          {
            companyId,
            action: 'company.suspend',
            outcome: 'success',
            createdAt: now,
          },
        ],
      });
    },
    { expectedCompanyGenerationId: expectedGenerationId },
  );
  if (!before || !after)
    throw new ApiError(
      500,
      '会社状態を確認できませんでした',
      'company_status_result_missing',
    );
  return { after };
};

export const reactivateCompany = async (
  db: DbClient,
  companyId: string,
  {
    reason = 'manual_reactivate',
    hostPin = '',
    operationContext = null,
    adminEventContext = null,
    expectedCompanyGenerationId = '',
    requireExpectedCompanyGenerationId = false,
  }: ReactivateCompanyOptions = {},
) => {
  await assertManagementSchemaReady(db);
  const rawExpectedGenerationId =
    operationContext?.companyGenerationId || expectedCompanyGenerationId;
  const expectedGenerationId = requireExpectedCompanyGenerationId
    ? assertValidCompanyGenerationId(rawExpectedGenerationId)
    : normalizeCompanyGenerationId(rawExpectedGenerationId);
  const now = Date.now();
  const normalizedReason = normalizeReason(reason, 'manual_reactivate');
  const normalizedHostPin = String(hostPin || '').trim();
  if (normalizedHostPin && !isValidPin(normalizedHostPin))
    throw new ApiError(
      400,
      'host PINは4桁で入力してください',
      'invalid_host_pin',
    );
  const pinHash = normalizedHostPin ? await hashPin(normalizedHostPin) : null;
  let before: CompanyAdminDetailWithGeneration | null = null;
  let after: CompanyAdminDetailWithGeneration | null = null;
  let hostPinUpdatedHostId: string | null = null;
  await runManagementCompanyWriteTransaction(
    db,
    companyId,
    async (tx) => {
      await assertNoActiveCompanyWriteLeases(tx, companyId);
      before = await readCompanyAdminDetailSnapshot(tx, companyId, {
        includeInternalGeneration: true,
      });
      const changed = await tx.execute({
        sql: `UPDATE companies SET status='active',suspended_reason=NULL,suspended_at=NULL,updated_at=? WHERE id=? AND status='inactive'`,
        args: [now, companyId],
      });
      if (changed.rowsAffected !== 1)
        throw new ApiError(
          409,
          '会社状態が変更されています。再読み込みしてください',
          'company_reactivate_conflict',
        );
      if (pinHash) {
        const primaryHost = (
          await tx.execute({
            sql: 'SELECT id FROM hosts WHERE company_id=? AND is_active=1 ORDER BY created_at ASC, id ASC LIMIT 1',
            args: [companyId],
          })
        ).rows[0];
        if (!primaryHost)
          throw new ApiError(
            409,
            '再開対象のactive hostが見つかりません',
            'reactivation_host_not_found',
          );
        const primaryHostId = readRequiredDbNonEmptyString(
          primaryHost.id,
          'hosts.id',
        );
        const pinUpdate = await tx.execute({
          sql: 'UPDATE hosts SET pin_hash=?,updated_at=? WHERE id=? AND company_id=? AND is_active=1',
          args: [pinHash, now, primaryHostId, companyId],
        });
        if (pinUpdate.rowsAffected !== 1)
          throw new ApiError(
            409,
            'host PINを更新できませんでした。再読み込みしてください',
            'host_update_conflict',
          );
        await revokeActorPasskeys(tx, {
          companyId,
          actorType: 'host',
          actorId: primaryHostId,
        });
        hostPinUpdatedHostId = primaryHostId;
      }
      await revokeCompanySessions(tx, { companyId, now });
      if (operationContext) {
        await tx.execute(
          operationContext.createAppliedCheckpointStatement({ companyId, now }),
        );
        await tx.execute(
          operationContext.createSecurityEventStatement({ companyId, now }),
        );
      }
      after = await readCompanyAdminDetailSnapshot(tx, companyId, {
        includeInternalGeneration: true,
      });
      await recordAdminCompanyMutationEvents(tx, adminEventContext, {
        audit: {
          action: 'company.reactivate',
          targetType: 'company',
          targetId: companyId,
          before,
          after: { ...after, reason: normalizedReason },
          createdAt: now,
        },
        securityEvents: [
          {
            companyId,
            action: 'company.reactivate',
            outcome: 'success',
            createdAt: now,
          },
          ...(hostPinUpdatedHostId
            ? [
                {
                  companyId,
                  action: 'host.pin.update',
                  outcome: 'success' as const,
                  details: {
                    hostId: hostPinUpdatedHostId,
                    source: 'company.reactivate',
                  },
                  createdAt: now,
                },
              ]
            : []),
        ],
      });
    },
    { expectedCompanyGenerationId: expectedGenerationId },
  );
  if (!before || !after)
    throw new ApiError(
      500,
      '会社状態を確認できませんでした',
      'company_status_result_missing',
    );
  return { after };
};
