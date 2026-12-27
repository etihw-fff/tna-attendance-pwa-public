import { ApiError } from '../http';
import type { DbClient, DbExecutor } from '../db/types';
import {
  readNullableDbString,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import { createId } from '../id';
import { createDeleteCompanySessionsStatement } from '../security/session';
import { assertLoginNameAvailable } from '../loginNames';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { normalizeDbUrlForCompare as normalizeDbUrl } from '../db/guards';
import {
  assertCompanyWriteAllowed,
  runManagementCompanyWriteTransaction,
} from '../companyWriteTransaction';
import {
  assertValidCompanyGenerationId,
  readCompanyDeleteState,
  readRequiredCompanyGenerationId,
  readCompanyStatus,
} from '../companyGeneration';
import {
  assertValidCompanyId,
  assertValidCompanyName,
  normalizeCompanyId,
} from '../companyInput';
import { assertNoActiveCompanyWriteLeases } from '../companyWriteLease';
import {
  createDeleteCompanyDatabaseCleanupStatement,
  ensureCompanyDatabaseCleanupRecord,
} from './companyDatabaseCleanup';
import { createOvertimePolicyUpsertStatement } from '../overtimePolicies';
import {
  assertValidBillingEmail,
  isDatabaseConstraintConflict,
  toCompanyConstraintConflictError,
  validateInternalCompanySettingsInput,
} from './companyInput';
import {
  assertNoDuplicateHostInputsInRequest,
  assertValidHostInput,
  createHostInsertStatementsForCompany,
  normalizeCreateHostInputs,
} from './companyHosts';
import {
  cleanupCompanyDatabaseAfterFailure,
  createCompanyDatabaseInsertStatement,
  provisionSafeCompanyDatabase,
} from './companyDatabaseProvisioning';
import type {
  ProvisionCompanyDatabaseFn,
  ProvisionedCompanyDatabase,
} from './companyDatabaseProvisioning';
import { readCompanyAdminDetail } from './companyReadModels';
import { clearCompanyRuntimeCaches } from './companyMutationSupport';
import type { OperationContext } from './companyMutationSupport';

type InputRecord = Record<string, unknown>;
type SqlValue = string | number | bigint | boolean | null;
type SqlStatement = { sql: string; args: SqlValue[] };
type ReplaceCompanyOptions = {
  operationContext: OperationContext;
  provisionCompanyDatabaseForReplace?: ProvisionCompanyDatabaseFn;
};

type CompanyDatabaseIdentity = {
  dbName: string;
  dbUrl: string;
};

const readRequiredJoinedDbString = (value: unknown, field: string): string => {
  const text = readNullableDbString(value, field);
  if (text === null || !text.trim())
    throw new Error(
      `Database row invariant violation: ${field} must be a non-empty string`,
    );
  return text;
};

const assertReplacementTargetBillingEmailUnchanged = (
  target: InputRecord,
  expectedBillingEmail: string | null,
): void => {
  const currentBillingEmail = readNullableDbString(
    target.billing_email,
    'companies.billing_email',
  );
  if (currentBillingEmail !== expectedBillingEmail) {
    throw new ApiError(
      409,
      '置き換え確認後に契約メールが変更されています。状態を確認してからやり直してください',
      'replace_billing_email_changed',
    );
  }
};

export const validateCompanyReplacementFromInternal = async (
  db: DbExecutor,
  replaceCompanyId: unknown,
  input: InputRecord = {},
) => {
  await assertManagementSchemaReady(db);
  const oldCompanyId = normalizeCompanyId(replaceCompanyId);
  assertValidCompanyId(oldCompanyId);
  await assertCompanyWriteAllowed(db, oldCompanyId);
  const before = await readCompanyAdminDetail(db, oldCompanyId);
  if (before.status !== 'inactive')
    throw new ApiError(
      409,
      '有効な会社は削除して登録し直せません',
      'replace_target_not_inactive',
    );
  if (!before.database?.dbName)
    throw new ApiError(
      409,
      '会社DB情報がないため登録し直しできません',
      'replace_target_database_missing',
    );

  const companyId = normalizeCompanyId(input.companyId);
  assertValidCompanyId(companyId);
  const name = assertValidCompanyName(input.companyName);
  const billingEmail = assertValidBillingEmail(input.billingEmail, {
    required: true,
  });
  if (before.billingEmail !== null && billingEmail !== before.billingEmail) {
    throw new ApiError(
      409,
      '確認済みメールと置き換え元の契約メールが一致しません',
      'replace_billing_email_mismatch',
    );
  }

  const settings = validateInternalCompanySettingsInput(input);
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
  const existingCompanyRow = existingCompany.rows[0];
  if (
    existingCompanyRow &&
    readRequiredDbNonEmptyString(existingCompanyRow.id, 'companies.id') !==
      oldCompanyId
  ) {
    throw new ApiError(
      409,
      'この会社IDは既に使われています',
      'company_id_exists',
    );
  }

  const existingEmail = await db.execute({
    sql: 'SELECT id FROM companies WHERE billing_email = ? LIMIT 1',
    args: [billingEmail],
  });
  const existingEmailRow = existingEmail.rows[0];
  if (
    existingEmailRow &&
    readRequiredDbNonEmptyString(existingEmailRow.id, 'companies.id') !==
      oldCompanyId
  ) {
    throw new ApiError(
      409,
      'このメールアドレスは既にTNA会社に紐づいています',
      'billing_email_exists',
    );
  }

  for (const host of hostInputs) {
    assertValidHostInput(host);
    await assertLoginNameAvailable(db, host.loginKey, {
      allowedCompanyId: oldCompanyId,
      message: 'このhost user名は既に使われています',
      code: 'login_name_exists',
    });
  }

  return {
    ok: true,
    replaceTargetBillingEmail: before.billingEmail,
    settings,
    hostInputs,
    company: {
      replaceCompanyId: oldCompanyId,
      companyId,
      companyName: name,
      billingEmail,
      planCode: settings.planCode,
    },
  };
};

export const replaceCompanyFromInternal = async (
  db: DbClient,
  replaceCompanyId: unknown,
  input: InputRecord = {},
  {
    operationContext,
    provisionCompanyDatabaseForReplace = provisionSafeCompanyDatabase,
  }: ReplaceCompanyOptions,
) => {
  await assertManagementSchemaReady(db);
  const expectedCompanyGenerationId = assertValidCompanyGenerationId(
    operationContext.companyGenerationId,
  );
  const validation = await validateCompanyReplacementFromInternal(
    db,
    replaceCompanyId,
    input,
  );
  const oldCompanyId = validation.company.replaceCompanyId;
  const companyId = validation.company.companyId;
  const name = validation.company.companyName;
  const billingEmail = validation.company.billingEmail;
  const expectedReplaceTargetBillingEmail =
    validation.replaceTargetBillingEmail;
  const {
    planCode,
    closingDayEnabled,
    closingDay,
    timeRoundingEnabled,
    timeRoundingMinutes,
    overtimeEnabled,
    overtimeStartTime,
  } = validation.settings;
  const hostInputs = validation.hostInputs;
  let provisionedDb: ProvisionedCompanyDatabase | null = null;
  let createdTursoDbName: string | null = null;
  let oldDatabaseForCleanup: CompanyDatabaseIdentity | null = null;
  const readOldDatabaseForCleanup = (): CompanyDatabaseIdentity | null =>
    oldDatabaseForCleanup;
  let managementCommitMayHaveSucceeded = false;

  try {
    provisionedDb = await provisionCompanyDatabaseForReplace({
      db,
      companyId,
      operation: 'company.replace.rollback',
    });
    createdTursoDbName = provisionedDb.createdTursoDbName;

    const now = Date.now();
    const hostStatements = await createHostInsertStatementsForCompany({
      companyId,
      hosts: hostInputs,
      now,
    });
    const sameCompanyId = companyId === oldCompanyId;
    const replacementGenerationId = sameCompanyId
      ? createId('company_generation')
      : '';
    const statements: SqlStatement[] = [
      createDeleteCompanySessionsStatement(oldCompanyId),
      {
        sql: 'DELETE FROM login_names WHERE company_id = ?',
        args: [oldCompanyId],
      },
      { sql: 'DELETE FROM users WHERE company_id = ?', args: [oldCompanyId] },
      { sql: 'DELETE FROM hosts WHERE company_id = ?', args: [oldCompanyId] },
      {
        sql: 'DELETE FROM company_databases WHERE company_id = ?',
        args: [oldCompanyId],
      },
      {
        sql: 'DELETE FROM company_overtime_policies WHERE company_id = ?',
        args: [oldCompanyId],
      },
      {
        sql: 'DELETE FROM overtime_reconciliation_jobs WHERE company_id = ?',
        args: [oldCompanyId],
      },
    ];

    if (sameCompanyId) {
      statements.push({
        sql: `UPDATE companies
              SET generation_id = ?, created_at = ?,
                  name = ?, billing_email = ?, status = 'active', plan_code = ?, closing_day_enabled = ?, closing_day = ?, time_rounding_enabled = ?, time_rounding_minutes = ?, overtime_enabled = ?,
                  suspended_reason = NULL, suspended_at = NULL, delete_state = NULL, delete_claim_token = NULL, delete_claim_expires_at = NULL, provisioned_by = 'internal_api', updated_at = ?
              WHERE id = ?`,
        args: [
          replacementGenerationId,
          now,
          name,
          billingEmail,
          planCode,
          closingDayEnabled,
          closingDay,
          timeRoundingEnabled,
          timeRoundingMinutes,
          overtimeEnabled,
          now,
          companyId,
        ],
      });
    } else {
      statements.push(
        { sql: 'DELETE FROM companies WHERE id = ?', args: [oldCompanyId] },
        {
          sql: `INSERT INTO companies (id, name, billing_email, status, plan_code, closing_day_enabled, closing_day, time_rounding_enabled, time_rounding_minutes, overtime_enabled, provisioned_by, created_at, updated_at)
                VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, 'internal_api', ?, ?)`,
          args: [
            companyId,
            name,
            billingEmail,
            planCode,
            closingDayEnabled,
            closingDay,
            timeRoundingEnabled,
            timeRoundingMinutes,
            overtimeEnabled,
            now,
            now,
          ],
        },
      );
    }

    statements.push(
      ...hostStatements,
      createOvertimePolicyUpsertStatement({
        companyId,
        overtimeEnabled,
        overtimeStartTime,
      }),
      createCompanyDatabaseInsertStatement({
        companyId,
        database: provisionedDb,
        now,
      }),
      createDeleteCompanyDatabaseCleanupStatement({
        operation: 'company.replace.rollback',
        dbName: provisionedDb.dbName,
      }),
    );

    await runManagementCompanyWriteTransaction(
      db,
      oldCompanyId,
      async (tx) => {
        await assertNoActiveCompanyWriteLeases(tx, oldCompanyId);
        const freshTarget = await tx.execute({
          sql: `SELECT c.status, c.delete_state, c.billing_email, c.generation_id, c.created_at, cd.db_name, cd.db_url
              FROM companies c
              LEFT JOIN company_databases cd ON cd.company_id = c.id
              WHERE c.id = ?
              LIMIT 1`,
          args: [oldCompanyId],
        });
        const target = freshTarget.rows[0];
        if (!target)
          throw new ApiError(
            404,
            '置き換え元の会社が見つかりません',
            'replace_target_not_found',
          );
        const deleteState = readCompanyDeleteState(target.delete_state);
        if (deleteState !== null) {
          throw new ApiError(
            423,
            '会社削除中のため、この操作は完了後に再実行してください',
            'company_delete_in_progress',
          );
        }
        const targetStatus = readCompanyStatus(target.status);
        if (targetStatus !== 'inactive')
          throw new ApiError(
            409,
            '有効な会社は削除して登録し直せません',
            'replace_target_not_inactive',
          );
        const targetDbName = readRequiredJoinedDbString(
          target.db_name,
          'company_databases.db_name',
        );
        const targetDbUrl = readRequiredJoinedDbString(
          target.db_url,
          'company_databases.db_url',
        );
        const replacedGenerationId = assertValidCompanyGenerationId(
          readRequiredDbNonEmptyString(
            target.generation_id,
            'companies.generation_id',
          ),
        );
        assertReplacementTargetBillingEmailUnchanged(
          target,
          expectedReplaceTargetBillingEmail,
        );
        oldDatabaseForCleanup = {
          dbName: targetDbName,
          dbUrl: targetDbUrl,
        };
        if (normalizeDbUrl(targetDbUrl).startsWith('libsql://')) {
          await ensureCompanyDatabaseCleanupRecord(tx, {
            companyId: oldCompanyId,
            companyGenerationId: replacedGenerationId,
            operation: 'company.replace.old_database',
            dbName: targetDbName,
            now,
          });
        }

        const existingCompany = await tx.execute({
          sql: 'SELECT id FROM companies WHERE id = ? LIMIT 1',
          args: [companyId],
        });
        const existingCompanyRow = existingCompany.rows[0];
        if (
          existingCompanyRow &&
          readRequiredDbNonEmptyString(
            existingCompanyRow.id,
            'companies.id',
          ) !== oldCompanyId
        ) {
          throw new ApiError(
            409,
            'この会社IDは既に使われています',
            'company_id_exists',
          );
        }

        const existingEmail = await tx.execute({
          sql: 'SELECT id FROM companies WHERE billing_email = ? LIMIT 1',
          args: [billingEmail],
        });
        const existingEmailRow = existingEmail.rows[0];
        if (
          existingEmailRow &&
          readRequiredDbNonEmptyString(existingEmailRow.id, 'companies.id') !==
            oldCompanyId
        ) {
          throw new ApiError(
            409,
            'このメールアドレスは既にTNA会社に紐づいています',
            'billing_email_exists',
          );
        }

        for (const host of hostInputs) {
          await assertLoginNameAvailable(tx, host.loginKey, {
            allowedCompanyId: oldCompanyId,
            message: 'このhost user名は既に使われています',
            code: 'login_name_exists',
          });
        }

        if (sameCompanyId) {
          await tx.execute({
            sql: `INSERT INTO company_generation_history(
                    generation_id, replacement_generation_id
                  ) VALUES (?, ?)`,
            args: [replacedGenerationId, replacementGenerationId],
          });
        }

        for (const statement of statements) await tx.execute(statement);
        operationContext.setCompanyGenerationId(
          await readRequiredCompanyGenerationId(tx, companyId),
        );
        await tx.execute(
          operationContext.createAppliedCheckpointStatement({ companyId, now }),
        );
        await tx.execute(
          operationContext.createSecurityEventStatement({ companyId, now }),
        );
        managementCommitMayHaveSucceeded = true;
      },
      { expectedCompanyGenerationId },
    );
  } catch (error) {
    if (createdTursoDbName && !managementCommitMayHaveSucceeded) {
      await cleanupCompanyDatabaseAfterFailure(db, {
        companyId,
        operation: 'company.replace.rollback',
        dbName: createdTursoDbName,
      });
    }
    if (isDatabaseConstraintConflict(error))
      throw toCompanyConstraintConflictError(error);
    throw error;
  }

  const oldDatabase = readOldDatabaseForCleanup();
  if (
    oldDatabase &&
    normalizeDbUrl(oldDatabase.dbUrl).startsWith('libsql://')
  ) {
    await cleanupCompanyDatabaseAfterFailure(db, {
      companyId: oldCompanyId,
      operation: 'company.replace.old_database',
      dbName: oldDatabase.dbName,
    });
  }

  clearCompanyRuntimeCaches(oldCompanyId);
  clearCompanyRuntimeCaches(companyId);
  return readCompanyAdminDetail(db, companyId, {
    includeInternalGeneration: true,
  });
};
