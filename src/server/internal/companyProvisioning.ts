import { isUnknownRecord } from '../../utils/unknownRecord';
import { ApiError } from '../http';
import type { DbClient, DbExecutor } from '../db/types';
import { assertValidCompanyName, normalizeCompanyId } from '../companyInput';
import {
  normalizeCompanyClosingDay,
  normalizeCompanySettingEnabled,
  normalizeCompanyTimeRoundingMinutes,
  normalizeStrictCompanyPlanCode,
} from '../companySettingsNormalization';
import {
  createCompanyFromInternal,
  findCompanyByBillingEmail,
  reactivateCompany,
  readCompanyAdminDetail,
  replaceCompanyFromInternal,
  suspendCompany,
  updateCompanySettings,
  validateCompanyCreateFromInternal,
  validateCompanyReplacementFromInternal,
} from '../admin/companies';
import type {
  CompanyAdminDetail,
  CompanyAdminDetailWithGeneration,
} from '../admin/companyReadModels';
import type { RequestOperationContext } from './requestLog';
import type {
  InternalCompanyResponse,
  InternalCompanySummary,
  InternalRecoveryResult,
} from './companyOperationContracts';
import type {
  InternalCompanyActionBody,
  InternalCompanyCreateBody,
  InternalCompanyReplaceBody,
  InternalCompanyReplaceValidationBody,
  InternalEmailStatusBody,
} from '../validation/internalCompanies';

type InputRecord = Record<string, unknown>;
type EmailStatusCompany = NonNullable<
  Awaited<ReturnType<typeof findCompanyByBillingEmail>>
>;

type InternalOperationContext = RequestOperationContext;
export type { InternalCompanyResponse, InternalRecoveryResult };

type InternalEmailStatusCompanySummary = {
  companyId: EmailStatusCompany['id'];
  companyName: EmailStatusCompany['name'];
  appStatus: EmailStatusCompany['status'];
  planCode: EmailStatusCompany['planCode'];
  userLimit: EmailStatusCompany['userLimit'];
  closingDayEnabled: EmailStatusCompany['closingDayEnabled'];
  closingDay: EmailStatusCompany['closingDay'];
  timeRoundingEnabled: EmailStatusCompany['timeRoundingEnabled'];
  timeRoundingMinutes: EmailStatusCompany['timeRoundingMinutes'];
  overtimeEnabled: EmailStatusCompany['overtimeFeatureEnabled'];
  overtimeStartTime: EmailStatusCompany['overtimeStartTime'];
  hasDatabase: EmailStatusCompany['hasDatabase'];
  host: EmailStatusCompany['host'];
};

const serializeInternalCompanySummary = (
  company: CompanyAdminDetail,
  companyGenerationId: string,
): InternalCompanySummary => ({
  companyId: company.id,
  companyGenerationId,
  companyName: company.name,
  appStatus: company.status,
  planCode: company.planCode,
  userLimit: company.userLimit,
  closingDayEnabled: company.closingDayEnabled,
  closingDay: company.closingDay,
  timeRoundingEnabled: company.timeRoundingEnabled,
  timeRoundingMinutes: company.timeRoundingMinutes,
  overtimeEnabled: company.overtimeFeatureEnabled,
  overtimeStartTime: company.overtimeStartTime,
});

const buildSucceededResponse = (
  company: CompanyAdminDetail,
  companyGenerationId: string,
): InternalCompanyResponse => ({
  ok: true,
  status: 'succeeded',
  company: serializeInternalCompanySummary(company, companyGenerationId),
});

const readCompanyOrNull = async (
  db: DbExecutor,
  companyId: string,
  { companyGenerationId = '' }: { companyGenerationId?: string } = {},
): Promise<CompanyAdminDetailWithGeneration | null> => {
  if (!companyId) return null;
  try {
    const company = await readCompanyAdminDetail(db, companyId, {
      includeInternalGeneration: true,
    });
    if (companyGenerationId && company.generationId !== companyGenerationId)
      return null;
    return company;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
};

const hasUsableProvisionedCompany = (
  company: Pick<CompanyAdminDetail, 'database' | 'hosts'> | null | undefined,
): boolean => Boolean(company?.database?.dbName && company.hosts.length);

const readInternalSettings = (body: InputRecord = {}): InputRecord =>
  isUnknownRecord(body.settings) ? body.settings : {};

const settingValue = (body: InputRecord = {}, key: string): unknown => {
  if (key === 'companyName') return body.companyName;
  return readInternalSettings(body)[key];
};

const hasRequestedCompanySettings = (body: InputRecord = {}): boolean =>
  [
    'companyName',
    'planCode',
    'closingDayEnabled',
    'closingDay',
    'timeRoundingEnabled',
    'timeRoundingMinutes',
    'overtimeEnabled',
  ].some((key) => settingValue(body, key) !== undefined);

const requestedCompanySettingsAlreadyApplied = (
  company: CompanyAdminDetail,
  body: InputRecord = {},
): boolean => {
  const requestedName = settingValue(body, 'companyName');
  if (
    requestedName !== undefined &&
    company.name !== assertValidCompanyName(requestedName)
  )
    return false;

  const planCode = settingValue(body, 'planCode');
  if (
    planCode !== undefined &&
    company.planCode !== normalizeStrictCompanyPlanCode(planCode)
  )
    return false;

  const closingDayEnabled = settingValue(body, 'closingDayEnabled');
  const effectiveClosingDayEnabled =
    closingDayEnabled === undefined
      ? company.closingDayEnabled
      : Boolean(normalizeCompanySettingEnabled(closingDayEnabled));
  if (
    closingDayEnabled !== undefined &&
    company.closingDayEnabled !== effectiveClosingDayEnabled
  )
    return false;
  const closingDay = settingValue(body, 'closingDay');
  if (closingDay !== undefined) {
    const expectedClosingDay = effectiveClosingDayEnabled
      ? normalizeCompanyClosingDay(closingDay)
      : null;
    if (company.closingDay !== expectedClosingDay) return false;
  }

  const timeRoundingEnabled = settingValue(body, 'timeRoundingEnabled');
  const effectiveTimeRoundingEnabled =
    timeRoundingEnabled === undefined
      ? company.timeRoundingEnabled
      : Boolean(normalizeCompanySettingEnabled(timeRoundingEnabled));
  if (
    timeRoundingEnabled !== undefined &&
    company.timeRoundingEnabled !== effectiveTimeRoundingEnabled
  )
    return false;
  const timeRoundingMinutes = settingValue(body, 'timeRoundingMinutes');
  if (timeRoundingMinutes !== undefined) {
    const expectedTimeRoundingMinutes = effectiveTimeRoundingEnabled
      ? normalizeCompanyTimeRoundingMinutes(timeRoundingMinutes)
      : 1;
    if (company.timeRoundingMinutes !== expectedTimeRoundingMinutes)
      return false;
  }

  const overtimeEnabled = settingValue(body, 'overtimeEnabled');
  if (
    overtimeEnabled !== undefined &&
    company.overtimeFeatureEnabled !==
      Boolean(normalizeCompanySettingEnabled(overtimeEnabled))
  )
    return false;

  return true;
};

export const recoverInternalCompanyOperation = async (
  db: DbExecutor,
  {
    action,
    companyId,
    companyGenerationId,
    body = {},
  }: {
    action: string;
    companyId: string;
    companyGenerationId: string;
    body?: InputRecord;
  },
): Promise<InternalRecoveryResult> => {
  if (action === 'company.create') {
    const targetCompanyId = normalizeCompanyId(body.companyId);
    const company = await readCompanyOrNull(db, targetCompanyId, {
      companyGenerationId,
    });
    if (!company) return { status: 'retry' };
    if (hasUsableProvisionedCompany(company))
      return {
        status: 'succeeded',
        response: buildSucceededResponse(company, company.generationId),
      };
    return { status: 'unknown' };
  }

  if (action === 'company.suspend') {
    const company = await readCompanyOrNull(db, companyId, {
      companyGenerationId,
    });
    if (!company) return { status: 'unknown' };
    if (company.status === 'inactive')
      return {
        status: 'succeeded',
        response: buildSucceededResponse(company, company.generationId),
      };
    return { status: 'retry' };
  }

  if (action === 'company.reactivate') {
    const company = await readCompanyOrNull(db, companyId, {
      companyGenerationId,
    });
    if (!company) return { status: 'unknown' };
    if (company.status === 'active')
      return {
        status: 'succeeded',
        response: buildSucceededResponse(company, company.generationId),
      };
    return { status: 'retry' };
  }

  if (action === 'company.settings.update') {
    if (!hasRequestedCompanySettings(body)) return { status: 'unknown' };
    const company = await readCompanyOrNull(db, companyId, {
      companyGenerationId,
    });
    if (!company) return { status: 'unknown' };
    if (requestedCompanySettingsAlreadyApplied(company, body))
      return {
        status: 'succeeded',
        response: buildSucceededResponse(company, company.generationId),
      };
    return { status: 'retry' };
  }

  if (action === 'company.replace') {
    const replacementCompanyId = normalizeCompanyId(body.companyId);
    const replacement = await readCompanyOrNull(db, replacementCompanyId, {
      companyGenerationId,
    });
    if (
      replacement &&
      replacement.status === 'active' &&
      hasUsableProvisionedCompany(replacement)
    ) {
      return {
        status: 'succeeded',
        response: buildSucceededResponse(replacement, replacement.generationId),
      };
    }
    const oldCompany = await readCompanyOrNull(db, companyId, {
      companyGenerationId,
    });
    if (
      oldCompany?.status === 'inactive' &&
      oldCompany.database?.dbName &&
      !replacement
    ) {
      return { status: 'retry' };
    }
    return { status: 'unknown' };
  }

  return { status: 'unknown' };
};

const serializeEmailStatusCompany = (
  company: EmailStatusCompany | null,
): InternalEmailStatusCompanySummary | null =>
  company
    ? {
        companyId: company.id,
        companyName: company.name,
        appStatus: company.status,
        planCode: company.planCode,
        userLimit: company.userLimit,
        closingDayEnabled: company.closingDayEnabled,
        closingDay: company.closingDay,
        timeRoundingEnabled: company.timeRoundingEnabled,
        timeRoundingMinutes: company.timeRoundingMinutes,
        overtimeEnabled: company.overtimeFeatureEnabled,
        overtimeStartTime: company.overtimeStartTime,
        hasDatabase: company.hasDatabase,
        host: company.host,
      }
    : null;

export const getCompanyEmailStatusFromInternalApi = async (
  db: DbExecutor,
  body: InternalEmailStatusBody,
) => {
  const company = await findCompanyByBillingEmail(db, body.email);
  if (!company) return { ok: true, state: 'new', company: null };
  return {
    ok: true,
    state: company.status === 'inactive' ? 'inactive' : 'active',
    company: serializeEmailStatusCompany(company),
  };
};

export const validateCompanyFromInternalApi = async (
  db: DbExecutor,
  body: InternalCompanyCreateBody,
) => {
  const company = await validateCompanyCreateFromInternal(db, body);
  return { ok: true, status: 'valid', company };
};

export const provisionCompanyFromInternalApi = async (
  db: DbClient,
  body: InternalCompanyCreateBody,
  operationContext: InternalOperationContext,
): Promise<InternalCompanyResponse> => {
  const company = await createCompanyFromInternal(db, body, {
    operationContext,
  });
  return buildSucceededResponse(company, operationContext.companyGenerationId);
};

export const suspendCompanyFromInternalApi = async (
  db: DbClient,
  companyId: string,
  body: InternalCompanyActionBody<'company.suspend'>,
  operationContext: InternalOperationContext,
): Promise<InternalCompanyResponse> => {
  const { after } = await suspendCompany(db, companyId, {
    reason: body.reason ?? 'manual_suspend',
    operationContext,
  });
  return buildSucceededResponse(after, operationContext.companyGenerationId);
};

export const reactivateCompanyFromInternalApi = async (
  db: DbClient,
  companyId: string,
  body: InternalCompanyActionBody<'company.reactivate'>,
  operationContext: InternalOperationContext,
): Promise<InternalCompanyResponse> => {
  const reason = body.reason ?? 'manual_reactivate';
  const hostPin = body.hostPin?.trim() ?? '';
  const { after } = await reactivateCompany(db, companyId, {
    reason,
    hostPin,
    operationContext,
  });
  return buildSucceededResponse(after, operationContext.companyGenerationId);
};

export const updateCompanySettingsFromInternalApi = async (
  db: DbClient,
  companyId: string,
  body: InternalCompanyActionBody<'company.settings.update'>,
  operationContext: InternalOperationContext,
): Promise<InternalCompanyResponse> => {
  const input = {
    ...(body.companyName === undefined
      ? {}
      : { companyName: body.companyName }),
    ...(body.settings ?? {}),
  };
  const { after } = await updateCompanySettings(db, companyId, input, {
    partial: true,
    operationContext,
  });
  return buildSucceededResponse(after, operationContext.companyGenerationId);
};

export const validateCompanyReplacementFromInternalApi = async (
  db: DbExecutor,
  companyId: string,
  body: InternalCompanyReplaceValidationBody,
) => {
  const result = await validateCompanyReplacementFromInternal(
    db,
    companyId,
    body,
  );
  return { ok: true, status: 'valid', company: result.company };
};

export const replaceCompanyFromInternalApi = async (
  db: DbClient,
  companyId: string,
  body: InternalCompanyReplaceBody,
  operationContext: InternalOperationContext,
): Promise<InternalCompanyResponse> => {
  const company = await replaceCompanyFromInternal(db, companyId, body, {
    operationContext,
  });
  return buildSucceededResponse(company, operationContext.companyGenerationId);
};
