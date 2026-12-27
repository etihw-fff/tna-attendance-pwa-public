import { ApiError } from '../http';
import { isUnknownRecord } from '../../utils/unknownRecord';
import { assertManagementSchemaReady } from '../db/managementSchema';
import { createHash } from 'node:crypto';
import {
  assertCompanyGenerationCurrent,
  isSupersededCompanyGenerationErrorCode,
  normalizeCompanyGenerationId,
} from '../companyGeneration';
import { readNullableDbInteger, readRequiredDbInteger } from '../db/rowValues';
import type { DbExecutor } from '../db/types';
import type { OperationContext } from '../admin/companies';
import type {
  InternalCompanyResponse,
  InternalRecoveryResult,
} from './companyOperationContracts';
import { isCompanyPlanCode } from '../../utils/companyPlans';

const serializeJson = (value: unknown): string => JSON.stringify(value ?? null);

const SENSITIVE_KEY_PATTERN = /pin|password|token|secret/i;

type JsonRecord = Record<string, unknown>;
type SqlStatement = {
  sql: string;
  args: Array<string | number | bigint | boolean | null>;
};
type RequestLogRow = {
  request_id?: unknown;
  status?: unknown;
  request_hash?: unknown;
  company_id?: unknown;
  company_generation_id?: unknown;
  applied_at?: unknown;
  response_json?: unknown;
  error_code?: unknown;
  error_message?: unknown;
  updated_at?: unknown;
  action?: unknown;
  method?: unknown;
  path?: unknown;
  request_json?: unknown;
};
type RecoveryInput = {
  log: RequestLogRow | null;
  requestId: string;
  action: string;
  companyId: string;
  companyGenerationId: string;
  requestHash: string;
  body?: JsonRecord;
};
type RecoveryCallback = (
  input: RecoveryInput,
) =>
  | InternalRecoveryResult
  | null
  | undefined
  | Promise<InternalRecoveryResult | null | undefined>;
type OperationStatementOptions = {
  companyId?: string;
  companyGenerationId?: string;
  now?: number;
};
type SecurityStatementOptions = OperationStatementOptions & {
  details?: unknown;
};
export type RequestOperationContext = Omit<
  OperationContext,
  | 'setCompanyGenerationId'
  | 'createAppliedCheckpointStatement'
  | 'createSecurityEventStatement'
> & {
  requestId: string;
  action: string;
  companyId: string;
  companyGenerationId: string;
  requestHash: string;
  setCompanyGenerationId: (value: string) => void;
  createAppliedCheckpointStatement: (
    input?: OperationStatementOptions,
  ) => SqlStatement;
  createSecurityEventStatement: (
    input?: SecurityStatementOptions,
  ) => SqlStatement;
};
type ExecuteCallback = (
  context: RequestOperationContext,
) => InternalCompanyResponse | Promise<InternalCompanyResponse>;
type OperationIdentity = {
  requestId: string;
  action: string;
  companyId?: string;
  companyGenerationId?: string;
  requestHash: string;
};
type SecurityEventStatementInput = {
  requestId: string;
  action: string;
  companyId?: string;
  companyGenerationId?: string;
  now?: number;
  details?: unknown;
};
type RunLoggedOptions = {
  requestId: string;
  action: string;
  companyId?: string;
  companyGenerationId?: string;
  method?: string;
  path?: string;
  requestHash: string;
  requestJson?: string;
  execute: ExecuteCallback;
  recover?: RecoveryCallback | null;
};
type RecoveryMaintenanceOptions = {
  staleBefore: number;
  now?: number;
  recover?: RecoveryCallback | null;
  limit?: number;
  deadline?: number;
  minRemainingMs?: number;
};

const toRequestLogRow = (value: unknown): RequestLogRow | null => {
  if (!isUnknownRecord(value)) return null;
  return {
    request_id: value.request_id,
    status: value.status,
    request_hash: value.request_hash,
    company_id: value.company_id,
    company_generation_id: value.company_generation_id,
    applied_at: value.applied_at,
    response_json: value.response_json,
    error_code: value.error_code,
    error_message: value.error_message,
    updated_at: value.updated_at,
    action: value.action,
    method: value.method,
    path: value.path,
    request_json: value.request_json,
  };
};

const hasAppliedCheckpoint = (
  log: RequestLogRow | null | undefined,
): log is RequestLogRow => {
  if (!log) return false;
  const appliedAt = readNullableDbInteger(
    log.applied_at,
    'internal_api_logs.applied_at',
  );
  return appliedAt !== null && appliedAt > 0;
};

const isNullableNumber = (value: unknown): value is number | null =>
  value === null || typeof value === 'number';

const isInternalCompanySummary = (
  value: unknown,
): value is InternalCompanyResponse['company'] => {
  if (!isUnknownRecord(value)) return false;
  return (
    typeof value.companyId === 'string' &&
    typeof value.companyGenerationId === 'string' &&
    typeof value.companyName === 'string' &&
    (value.appStatus === 'active' || value.appStatus === 'inactive') &&
    typeof value.planCode === 'string' &&
    isCompanyPlanCode(value.planCode) &&
    isNullableNumber(value.userLimit) &&
    typeof value.closingDayEnabled === 'boolean' &&
    isNullableNumber(value.closingDay) &&
    typeof value.timeRoundingEnabled === 'boolean' &&
    typeof value.timeRoundingMinutes === 'number' &&
    typeof value.overtimeEnabled === 'boolean' &&
    typeof value.overtimeStartTime === 'string'
  );
};

const isInternalCompanyResponse = (
  value: unknown,
): value is InternalCompanyResponse => {
  if (!isUnknownRecord(value)) return false;
  return (
    value.ok === true &&
    value.status === 'succeeded' &&
    isInternalCompanySummary(value.company)
  );
};

const isSucceededRecoveryResult = (
  value: InternalRecoveryResult | null | undefined,
): value is Extract<InternalRecoveryResult, { status: 'succeeded' }> =>
  value?.status === 'succeeded' && isInternalCompanyResponse(value.response);

const parseStoredInternalCompanyResponse = (
  value: unknown,
): InternalCompanyResponse => {
  const parsed: unknown = JSON.parse(String(value ?? ''));
  if (!isInternalCompanyResponse(parsed)) {
    throw new Error('Stored internal API response has an invalid shape.');
  }
  return parsed;
};

const readLogCompanyGenerationId = (
  log: RequestLogRow,
  fallback = '',
): string => {
  const value = log.company_generation_id;
  return value === null || value === undefined || value === ''
    ? fallback
    : normalizeCompanyGenerationId(value);
};

const redactSensitiveValues = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(redactSensitiveValues);
  if (!isUnknownRecord(value)) return value;
  const record = value;
  return Object.fromEntries(
    Object.entries(record).map(([key, child]) => [
      key,
      SENSITIVE_KEY_PATTERN.test(key)
        ? '[redacted]'
        : redactSensitiveValues(child),
    ]),
  );
};

const sanitizeRequestJson = (requestJson: unknown): string => {
  const parsed: unknown = JSON.parse(String(requestJson || '{}'));
  if (!isUnknownRecord(parsed)) {
    throw new Error('Internal API request JSON must be an object.');
  }
  return JSON.stringify(redactSensitiveValues(parsed));
};

const PROCESSING_STALE_MS = 15 * 60 * 1000;

const serializeError = (error: unknown): { name: string; message: string } => ({
  name: error instanceof Error ? error.name : 'Error',
  message: String(error instanceof Error ? error.message : error || ''),
});

const logServerError = (event: string, details: JsonRecord = {}): void => {
  console.error(
    JSON.stringify({
      event,
      ...details,
    }),
  );
};

const createAppliedLogStatement = ({
  requestId,
  action,
  requestHash,
  companyId,
  companyGenerationId = '',
  now = Date.now(),
}: {
  requestId: string;
  action: string;
  requestHash: string;
  companyId?: string;
  companyGenerationId?: string;
  now?: number;
}): SqlStatement => ({
  sql: `UPDATE internal_api_logs
        SET company_id = ?, company_generation_id = ?, applied_at = ?, updated_at = ?
        WHERE request_id = ? AND action = ? AND request_hash = ? AND status = 'processing'`,
  args: [
    companyId || null,
    companyGenerationId || null,
    now,
    now,
    requestId,
    action,
    requestHash,
  ],
});

const createInternalSecurityEventId = ({
  requestId,
  action,
}: {
  requestId: string;
  action: string;
}): string =>
  `sec_internal_${createHash('sha256')
    .update(`${String(requestId || '')}\0${String(action || '')}`)
    .digest('hex')
    .slice(0, 32)}`;

const createInternalSecurityEventStatement = ({
  requestId,
  action,
  companyId = '',
  companyGenerationId = '',
  now = Date.now(),
  details = null,
}: SecurityEventStatementInput): SqlStatement => {
  const eventCompanyId = companyId;
  const eventGenerationId = companyGenerationId;
  return {
    sql: `INSERT OR IGNORE INTO security_events
          (id, company_id, company_generation_id, actor_type, actor_id, action, outcome, details_json, created_at)
          SELECT ?, ?, ?, 'internal', ?, ?, 'success', ?, ?
          WHERE ? <> ''
            AND EXISTS (
            SELECT 1 FROM companies
            WHERE id = ?
              AND generation_id = ?
              AND delete_state IS NULL
          )`,
    args: [
      createInternalSecurityEventId({ requestId, action }),
      eventCompanyId || null,
      eventGenerationId || null,
      requestId,
      action,
      details === null || details === undefined ? null : serializeJson(details),
      now,
      eventGenerationId,
      eventCompanyId,
      eventGenerationId,
    ],
  };
};

const createOperationContext = ({
  requestId,
  action,
  companyId = '',
  companyGenerationId = '',
  requestHash,
}: OperationIdentity): RequestOperationContext => {
  const context: RequestOperationContext = {
    requestId,
    action,
    companyId,
    companyGenerationId,
    requestHash,
    setCompanyGenerationId(value: string) {
      context.companyGenerationId = value;
    },
    createAppliedCheckpointStatement: ({
      companyId: appliedCompanyId = companyId,
      companyGenerationId:
        appliedCompanyGenerationId = context.companyGenerationId,
      now = Date.now(),
    } = {}) =>
      createAppliedLogStatement({
        requestId,
        action,
        requestHash,
        companyId: appliedCompanyId,
        companyGenerationId: appliedCompanyGenerationId,
        now,
      }),
    createSecurityEventStatement: ({
      companyId: eventCompanyId = companyId,
      companyGenerationId:
        eventCompanyGenerationId = context.companyGenerationId,
      now = Date.now(),
      details = null,
    } = {}) =>
      createInternalSecurityEventStatement({
        requestId,
        action,
        companyId: eventCompanyId,
        companyGenerationId: eventCompanyGenerationId,
        now,
        details,
      }),
  };
  return context;
};

const readExistingLog = async (
  db: DbExecutor,
  requestId: string,
): Promise<RequestLogRow | null> => {
  const existingResult = await db.execute({
    sql: `SELECT request_id, status, request_hash, company_id, company_generation_id, applied_at, response_json, error_code, error_message, updated_at, action, method, path, request_json
          FROM internal_api_logs
          WHERE request_id = ?
          LIMIT 1`,
    args: [requestId],
  });
  return toRequestLogRow(existingResult.rows[0]);
};

const markLogUnknown = async (
  db: DbExecutor,
  { requestId, message }: { requestId: string; message: string },
): Promise<boolean> => {
  const result = await db.execute({
    sql: `UPDATE internal_api_logs
          SET status = 'unknown', error_code = 'request_processing_state_unknown', error_message = ?, updated_at = ?
          WHERE request_id = ? AND status = 'processing'`,
    args: [message, Date.now(), requestId],
  });
  return result.rowsAffected === 1;
};

const markLogSucceeded = async (
  db: DbExecutor,
  {
    requestId,
    response,
  }: {
    requestId: string;
    response: InternalCompanyResponse;
  },
): Promise<void> => {
  const result = await db.execute({
    sql: `UPDATE internal_api_logs
          SET company_id = ?, company_generation_id = ?, status = 'succeeded', response_json = ?, error_code = NULL, error_message = NULL, updated_at = ?
          WHERE request_id = ?`,
    args: [
      response.company.companyId,
      response.company.companyGenerationId,
      serializeJson(response),
      Date.now(),
      requestId,
    ],
  });
  if (result.rowsAffected !== 1)
    throw new Error('internal_api_log_succeeded_update_missed');
};

const markLogFailed = async (
  db: DbExecutor,
  { requestId, error }: { requestId: string; error: unknown },
): Promise<void> => {
  const code = error instanceof ApiError ? error.code : 'internal_server_error';
  const message =
    error instanceof Error ? error.message : 'Internal Server Error';
  await db.execute({
    sql: `UPDATE internal_api_logs
          SET status = 'failed', error_code = ?, error_message = ?, updated_at = ?
          WHERE request_id = ?`,
    args: [code, message, Date.now(), requestId],
  });
};

const parseRequestBody = (requestJson: unknown): JsonRecord =>
  JSON.parse(String(requestJson ?? ''));

const deleteProcessingLogForMissingCompany = async (
  db: DbExecutor,
  {
    requestId,
    companyId,
    companyGenerationId = '',
    error,
  }: {
    requestId: string;
    companyId: string;
    companyGenerationId?: string;
    error: unknown;
  },
): Promise<boolean> => {
  if (
    !(error instanceof ApiError) ||
    !isSupersededCompanyGenerationErrorCode(error.code) ||
    !companyId
  )
    return false;
  const company = (
    await db.execute({
      sql: 'SELECT id, generation_id FROM companies WHERE id = ? LIMIT 1',
      args: [companyId],
    })
  ).rows[0];
  const expectedGenerationId = companyGenerationId;
  if (
    company &&
    (!expectedGenerationId ||
      normalizeCompanyGenerationId(company.generation_id) ===
        expectedGenerationId)
  )
    return false;
  await db.execute({
    sql: `DELETE FROM internal_api_logs
          WHERE request_id = ?
            AND company_id = ?
            AND status = 'processing'
            AND (? = '' OR company_generation_id = ?)`,
    args: [requestId, companyId, expectedGenerationId, expectedGenerationId],
  });
  return true;
};

const recoverAppliedRequest = async (
  db: DbExecutor,
  {
    requestId,
    action,
    companyId,
    companyGenerationId = '',
    requestHash,
    recover,
  }: {
    requestId: string;
    action: string;
    companyId: string;
    companyGenerationId?: string;
    requestHash: string;
    recover: RecoveryCallback | null | undefined;
  },
): Promise<InternalCompanyResponse | null> => {
  if (typeof recover !== 'function') return null;
  const existing = await readExistingLog(db, requestId);
  if (!hasAppliedCheckpoint(existing)) return null;
  const recovery = await recover({
    log: existing,
    requestId,
    action,
    companyId,
    companyGenerationId,
    requestHash,
  });
  if (!isSucceededRecoveryResult(recovery)) return null;
  const recoveredResponse = recovery.response;
  await markLogSucceeded(db, {
    requestId,
    response: recoveredResponse,
  });
  return recoveredResponse;
};

export const runLoggedInternalOperation = async (
  db: DbExecutor,
  {
    requestId,
    action,
    companyId = '',
    companyGenerationId = '',
    method = '',
    path = '',
    requestHash,
    requestJson,
    execute,
    recover = null,
  }: RunLoggedOptions,
): Promise<{
  alreadyProcessed: boolean;
  response: InternalCompanyResponse;
}> => {
  await assertManagementSchemaReady(db);
  const initialCompanyGenerationId = companyGenerationId;
  const operationContext = createOperationContext({
    requestId,
    action,
    companyId,
    companyGenerationId: initialCompanyGenerationId,
    requestHash,
  });
  const now = Date.now();

  try {
    await db.execute({
      sql: `INSERT INTO internal_api_logs
            (request_id, action, company_id, company_generation_id, method, path, status, request_hash, request_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'processing', ?, ?, ?, ?)`,
      args: [
        requestId,
        action,
        companyId || null,
        initialCompanyGenerationId || null,
        String(method || '').toUpperCase() || null,
        path || null,
        requestHash,
        sanitizeRequestJson(requestJson),
        now,
        now,
      ],
    });
  } catch (error) {
    let existing;
    try {
      existing = await readExistingLog(db, requestId);
    } catch {
      throw error;
    }
    if (!existing) throw error;
    if (existing.request_hash !== requestHash) {
      throw new ApiError(
        409,
        '同じrequestIdで異なる内容のリクエストは実行できません',
        'request_id_conflict',
      );
    }
    const existingCompanyGenerationId = readLogCompanyGenerationId(
      existing,
      initialCompanyGenerationId,
    );
    if (
      String(existing.action || '') !== action ||
      String(existing.method || '').toUpperCase() !==
        String(method || '').toUpperCase() ||
      String(existing.path || '') !== path
    ) {
      throw new ApiError(
        409,
        '同じrequestIdで異なる操作は実行できません',
        'request_id_conflict',
      );
    }
    if (existing.status === 'succeeded') {
      const storedResponse = parseStoredInternalCompanyResponse(
        existing.response_json,
      );
      return {
        alreadyProcessed: true,
        response: storedResponse,
      };
    }
    if (existing.status === 'processing') {
      if (
        Date.now() -
          readRequiredDbInteger(
            existing.updated_at,
            'internal_api_logs.updated_at',
          ) >
        PROCESSING_STALE_MS
      ) {
        if (hasAppliedCheckpoint(existing) && typeof recover === 'function') {
          try {
            const recovery = await recover({
              log: existing,
              requestId,
              action,
              companyId,
              companyGenerationId: existingCompanyGenerationId,
              requestHash,
            });
            if (isSucceededRecoveryResult(recovery)) {
              const recoveredResponse = recovery.response;
              await markLogSucceeded(db, {
                requestId,
                response: recoveredResponse,
              });
              return {
                alreadyProcessed: true,
                response: recoveredResponse,
              };
            }
          } catch (recoveryError) {
            logServerError('internal_request_recovery_failed', {
              requestId,
              action,
              error: serializeError(recoveryError),
            });
          }
        }
        await markLogUnknown(db, {
          requestId,
          message: hasAppliedCheckpoint(existing)
            ? 'このrequestIdの適用記録はありますが、応答を安全に復元できません。AdminのRecovery画面で確認してください。'
            : 'このrequestId固有の適用記録を確認できません。外形的な会社状態だけでは成功扱いにせず、AdminのRecovery画面で確認してください。',
        });
        throw new ApiError(
          409,
          '前回の内部API処理状態を確認できません',
          'request_processing_state_unknown',
        );
      }
      throw new ApiError(
        409,
        '同じrequestIdの処理が進行中です',
        'request_already_processing',
      );
    }
    if (existing.status === 'unknown') {
      if (hasAppliedCheckpoint(existing) && typeof recover === 'function') {
        try {
          const recoveredResponse = await recoverAppliedRequest(db, {
            requestId,
            action,
            companyId: String(existing.company_id || companyId || ''),
            companyGenerationId: existingCompanyGenerationId,
            requestHash,
            recover,
          });
          if (recoveredResponse) {
            return {
              alreadyProcessed: true,
              response: recoveredResponse,
            };
          }
        } catch (recoveryError) {
          logServerError('internal_request_unknown_recovery_failed', {
            requestId,
            action,
            error: serializeError(recoveryError),
          });
        }
      }
      throw new ApiError(
        409,
        String(
          existing.error_message || '同じrequestIdの処理状態を確認できません',
        ),
        String(existing.error_code || 'request_processing_state_unknown'),
      );
    }
    throw new ApiError(
      409,
      String(existing.error_message || '同じrequestIdの処理は失敗済みです'),
      String(existing.error_code || 'request_already_failed'),
    );
  }

  if (companyId && initialCompanyGenerationId) {
    try {
      await assertCompanyGenerationCurrent(db, {
        companyId,
        expectedCompanyGenerationId: initialCompanyGenerationId,
      });
    } catch (error) {
      let deletedAfterCompanyDelete = false;
      try {
        deletedAfterCompanyDelete = await deleteProcessingLogForMissingCompany(
          db,
          {
            requestId,
            companyId,
            companyGenerationId: initialCompanyGenerationId,
            error,
          },
        );
      } catch (cleanupError) {
        logServerError('internal_request_processing_log_cleanup_failed', {
          requestId,
          action,
          companyId,
          error: serializeError(cleanupError),
        });
      }
      if (!deletedAfterCompanyDelete) {
        try {
          await markLogFailed(db, { requestId, error });
        } catch (markError) {
          logServerError('internal_request_failure_log_update_failed', {
            requestId,
            action,
            companyId,
            error: serializeError(markError),
          });
        }
      }
      throw error;
    }
  }

  let response: InternalCompanyResponse;
  try {
    response = await execute(operationContext);
  } catch (error) {
    let appliedLog: RequestLogRow | null = null;
    try {
      const currentLog = await readExistingLog(db, requestId);
      if (hasAppliedCheckpoint(currentLog)) appliedLog = currentLog;
    } catch (checkpointError) {
      logServerError(
        'internal_request_applied_checkpoint_read_failed_after_execute_error',
        {
          requestId,
          action,
          error: serializeError(checkpointError),
        },
      );
    }

    if (appliedLog) {
      try {
        const recoveredResponse = await recoverAppliedRequest(db, {
          requestId,
          action,
          companyId: String(appliedLog.company_id || companyId || ''),
          companyGenerationId: readLogCompanyGenerationId(
            appliedLog,
            initialCompanyGenerationId,
          ),
          requestHash,
          recover,
        });
        if (recoveredResponse) {
          return {
            alreadyProcessed: false,
            response: recoveredResponse,
          };
        }
      } catch (recoveryError) {
        logServerError('internal_request_recovery_failed_after_execute_error', {
          requestId,
          action,
          error: serializeError(recoveryError),
        });
      }
      try {
        await markLogUnknown(db, {
          requestId,
          message:
            '内部API処理は適用済みですが、応答を安全に復元できません。AdminのRecovery画面で確認してください。',
        });
      } catch (logError) {
        logServerError(
          'internal_request_unknown_log_update_failed_after_execute_error',
          {
            requestId,
            action,
            error: serializeError(logError),
          },
        );
      }
      throw new ApiError(
        409,
        '内部API処理は適用済みですが応答を復元できません',
        'request_processing_state_unknown',
      );
    }

    try {
      const deletedAfterCompanyDelete =
        await deleteProcessingLogForMissingCompany(db, {
          requestId,
          companyId,
          companyGenerationId: initialCompanyGenerationId,
          error,
        });
      if (!deletedAfterCompanyDelete)
        await markLogFailed(db, { requestId, error });
    } catch (logError) {
      logServerError('internal_request_failed_log_update_failed', {
        requestId,
        action,
        error: serializeError(logError),
      });
    }
    throw error;
  }

  try {
    await markLogSucceeded(db, {
      requestId,
      response,
    });
  } catch (error) {
    logServerError('internal_request_success_log_update_failed', {
      requestId,
      action,
      companyId: response.company.companyId,
      error: serializeError(error),
    });
    let markedUnknown = false;
    try {
      markedUnknown = await markLogUnknown(db, {
        requestId,
        message:
          '内部API処理は完了しましたが、ログ確定に失敗しました。親サイト側で会社状態を照合してください。',
      });
    } catch (unknownError) {
      logServerError('internal_request_unknown_log_update_failed', {
        requestId,
        action,
        error: serializeError(unknownError),
      });
    }
    if (!markedUnknown) {
      throw new ApiError(
        409,
        '内部API処理は完了しましたが処理状態を保存できません',
        'request_processing_state_unknown',
      );
    }
  }
  return {
    alreadyProcessed: false,
    response,
  };
};

export const recoverStaleInternalApiLogs = async (
  db: DbExecutor,
  {
    staleBefore,
    now = Date.now(),
    recover,
    limit = 50,
    deadline = 0,
    minRemainingMs = 0,
  }: RecoveryMaintenanceOptions,
): Promise<{
  selected: number;
  recovered: number;
  unknown: number;
  failedRecovery: number;
  skippedByBudget: number;
  completed: boolean;
  updatedAt: number;
}> => {
  const normalizedLimit = Math.max(1, Math.min(200, limit));
  const result = await db.execute({
    sql: `SELECT request_id, action, company_id, company_generation_id, applied_at, request_hash, request_json, updated_at
          FROM internal_api_logs
          WHERE status = 'processing' AND updated_at <= ?
          ORDER BY updated_at ASC
          LIMIT ?`,
    args: [staleBefore, normalizedLimit],
  });
  let recovered = 0;
  let unknown = 0;
  let failedRecovery = 0;
  let processed = 0;
  let skippedByBudget = 0;
  for (const rawLog of result.rows) {
    if (deadline > 0 && Date.now() + Math.max(0, minRemainingMs) > deadline) {
      skippedByBudget = result.rows.length - processed;
      break;
    }
    processed += 1;
    const log = toRequestLogRow(rawLog);
    if (!log) continue;
    const action = String(log.action || '');
    const requestHash = String(log.request_hash || '');
    const companyGenerationId = readLogCompanyGenerationId(log);
    if (hasAppliedCheckpoint(log) && typeof recover === 'function') {
      try {
        const requestId = String(log.request_id || '');
        const recovery = await recover({
          log,
          requestId,
          action,
          companyId: String(log.company_id || ''),
          companyGenerationId,
          requestHash,
          body: parseRequestBody(log.request_json),
        });
        if (isSucceededRecoveryResult(recovery)) {
          const recoveredResponse = recovery.response;
          await markLogSucceeded(db, {
            requestId,
            response: recoveredResponse,
          });
          recovered += 1;
          continue;
        }
      } catch (error) {
        failedRecovery += 1;
        logServerError('internal_request_maintenance_recovery_failed', {
          requestId: String(log.request_id || ''),
          action,
          error: serializeError(error),
        });
      }
    }
    const markedUnknown = await markLogUnknown(db, {
      requestId: String(log.request_id || ''),
      message: hasAppliedCheckpoint(log)
        ? '定期maintenanceで適用済みcheckpointを確認しましたが、応答を安全に復元できません。AdminのRecovery画面で確認してください。'
        : '定期maintenanceでstale processingを確認しましたが、このrequestId固有の適用記録を確認できません。AdminのRecovery画面で確認してください。',
    });
    if (markedUnknown) unknown += 1;
  }
  return {
    selected: result.rows.length,
    recovered,
    unknown,
    failedRecovery,
    skippedByBudget,
    completed: skippedByBudget === 0 && result.rows.length < normalizedLimit,
    updatedAt: now,
  };
};
