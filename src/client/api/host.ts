import { z } from 'zod';
import { requestJson } from './core';
import {
  attendanceRecordSchema,
  clockTimeSchema,
  closingDaySchema,
  companyPolicySchema,
  monthlyLockSchema,
  monthlyPeriodRangeSchema,
  overtimePolicySchema,
  periodSchema,
  timeRoundingMinutesSchema,
  userSchema,
} from './schemas';
import type { ApiObject, HostDashboard, NormalizedUser } from './types';
import {
  BREAK_INPUT_MODES,
  MAX_BREAK_MINUTES,
} from '../../utils/breakSettings';
import type { BreakInputMode } from '../../utils/breakSettings';
import { OVERTIME_RECONCILIATION_STATUSES } from '../../utils/overtimeSettings';

const nonEmptyStringSchema = z.string().min(1);
const okSchema = z.literal(true);

const hostIdentitySessionSchema = z
  .object({
    role: z.literal('host'),
    hostId: nonEmptyStringSchema,
    companyId: nonEmptyStringSchema,
    companyName: nonEmptyStringSchema,
    displayName: nonEmptyStringSchema,
    loginName: nonEmptyStringSchema,
  })
  .strict();

type CompanyPeriodInput = {
  companyId: string;
  period: string;
};

type HostUserInput = {
  companyId: string;
  displayName: string;
  loginName: string;
  pin: string;
};

type HostUserUpdateInput = {
  userId: string;
  expectedUpdatedAt: number;
  displayName: string;
  loginName: string;
  pin?: string;
};

type HostSettingsInput = {
  currentCompanyId: string;
  companyId?: string;
  companyName?: string;
  hostDisplayName?: string;
  hostLoginId?: string;
  hostPin?: string;
};

const hostDashboardResponseSchema = z
  .object({
    ok: okSchema,
    users: z.array(userSchema),
    historicalUsers: z.array(userSchema),
    company: companyPolicySchema,
    records: z.array(attendanceRecordSchema),
    lock: monthlyLockSchema.nullable(),
    periodRange: monthlyPeriodRangeSchema,
    currentPeriod: periodSchema,
  })
  .strict();
const userMutationResponseSchema = z
  .object({
    ok: okSchema,
    user: userSchema,
  })
  .strict();
const userDeactivationResponseSchema = z
  .object({
    ok: okSchema,
    deactivated: z.literal(true),
    userId: nonEmptyStringSchema,
  })
  .strict();
const hostSettingsResponseSchema = z
  .object({
    ok: okSchema,
    session: hostIdentitySessionSchema,
  })
  .strict();
const revealPinResponseSchema = z
  .object({ ok: okSchema, pin: z.string() })
  .strict();
const breakSettingsResponseSchema = z
  .object({
    ok: okSchema,
    settings: z
      .object({
        breakInputMode: z.enum(BREAK_INPUT_MODES),
        breakPresetMinutes: z.array(
          z.number().int().min(0).max(MAX_BREAK_MINUTES),
        ),
      })
      .strict(),
  })
  .strict();
const closingDaySettingsResponseSchema = z
  .object({
    ok: okSchema,
    settings: z.object({ closingDay: closingDaySchema }).strict(),
  })
  .strict();
const timeRoundingSettingsResponseSchema = z
  .object({
    ok: okSchema,
    settings: z
      .object({ timeRoundingMinutes: timeRoundingMinutesSchema })
      .strict(),
  })
  .strict();
const overtimeSettingsResponseSchema = z
  .object({
    ok: okSchema,
    settings: z
      .object({
        overtimeStartTime: clockTimeSchema,
        overtimePolicies: z.array(overtimePolicySchema),
        reconciliation: z
          .object({
            status: z.enum(OVERTIME_RECONCILIATION_STATUSES),
            policyHistoryReadError: z.boolean(),
          })
          .strict(),
      })
      .strict(),
  })
  .strict();

type HostDashboardResponse = z.infer<typeof hostDashboardResponseSchema>;
type UserMutationResponse = z.infer<typeof userMutationResponseSchema>;
type UserDeactivationResponse = z.infer<typeof userDeactivationResponseSchema>;
type HostIdentitySession = z.infer<typeof hostIdentitySessionSchema>;
type HostSettingsResponse = z.infer<typeof hostSettingsResponseSchema>;
type BreakSettingsResponse = z.infer<typeof breakSettingsResponseSchema>;
type ClosingDaySettingsResponse = z.infer<
  typeof closingDaySettingsResponseSchema
>;
type TimeRoundingSettingsResponse = z.infer<
  typeof timeRoundingSettingsResponseSchema
>;
type OvertimeSettingsResponse = z.infer<typeof overtimeSettingsResponseSchema>;

export type RevealHostUserPinResponse = z.infer<typeof revealPinResponseSchema>;

export type HostBasicSettingsResult = {
  session: HostIdentitySession;
};

export type HostBreakSettingsResult = {
  breakInputMode: BreakInputMode;
  breakPresetMinutes: number[];
};

export type HostClosingDaySettingsResult = {
  closingDay: number | null;
};

export type HostTimeRoundingSettingsResult = {
  timeRoundingMinutes: number;
};

export type HostOvertimeSettingsResult = OvertimeSettingsResponse['settings'];

const isHostDashboardResponse = (
  payload: ApiObject,
): payload is ApiObject & HostDashboardResponse =>
  hostDashboardResponseSchema.safeParse(payload).success;
const isUserMutationResponse = (
  payload: ApiObject,
): payload is ApiObject & UserMutationResponse =>
  userMutationResponseSchema.safeParse(payload).success;
const isUserDeactivationResponse = (
  payload: ApiObject,
): payload is ApiObject & UserDeactivationResponse =>
  userDeactivationResponseSchema.safeParse(payload).success;
const isHostSettingsResponse = (
  payload: ApiObject,
): payload is ApiObject & HostSettingsResponse =>
  hostSettingsResponseSchema.safeParse(payload).success;
const isRevealPinResponse = (
  payload: ApiObject,
): payload is ApiObject & RevealHostUserPinResponse =>
  revealPinResponseSchema.safeParse(payload).success;
const isBreakSettingsResponse = (
  payload: ApiObject,
): payload is ApiObject & BreakSettingsResponse =>
  breakSettingsResponseSchema.safeParse(payload).success;
const isClosingDaySettingsResponse = (
  payload: ApiObject,
): payload is ApiObject & ClosingDaySettingsResponse =>
  closingDaySettingsResponseSchema.safeParse(payload).success;
const isTimeRoundingSettingsResponse = (
  payload: ApiObject,
): payload is ApiObject & TimeRoundingSettingsResponse =>
  timeRoundingSettingsResponseSchema.safeParse(payload).success;
const isOvertimeSettingsResponse = (
  payload: ApiObject,
): payload is ApiObject & OvertimeSettingsResponse =>
  overtimeSettingsResponseSchema.safeParse(payload).success;

export const revealHostUserPin = ({
  userId,
}: {
  userId: string;
}): Promise<RevealHostUserPinResponse> =>
  requestJson(
    `/api/host/users/${encodeURIComponent(userId)}/pin`,
    { method: 'POST' },
    isRevealPinResponse,
  );

export const fetchHostDashboard = async ({
  companyId,
  period,
}: CompanyPeriodInput): Promise<HostDashboard> => {
  const params = new URLSearchParams({ companyId, period });
  const payload = await requestJson(
    `/api/host/dashboard?${params.toString()}`,
    {},
    isHostDashboardResponse,
  );
  return {
    users: payload.users,
    historicalUsers: payload.historicalUsers,
    company: payload.company,
    records: payload.records,
    lock: payload.lock,
    periodRange: payload.periodRange,
    currentPeriod: payload.currentPeriod,
  };
};

export const createHostUser = async ({
  companyId,
  displayName,
  loginName,
  pin,
}: HostUserInput): Promise<NormalizedUser> => {
  const payload = await requestJson(
    '/api/host/users',
    {
      method: 'POST',
      body: { companyId, displayName, loginName, pin },
    },
    isUserMutationResponse,
  );
  return payload.user;
};

export const updateHostUser = async ({
  userId,
  expectedUpdatedAt,
  displayName,
  loginName,
  pin,
}: HostUserUpdateInput): Promise<NormalizedUser> => {
  const body: {
    expectedUpdatedAt: number;
    displayName: string;
    loginName: string;
    pin?: string;
  } = {
    expectedUpdatedAt,
    displayName,
    loginName,
  };
  if (pin !== undefined) body.pin = pin;
  const payload = await requestJson(
    `/api/host/users/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body,
    },
    isUserMutationResponse,
  );
  return payload.user;
};

export const deactivateHostUser = ({
  userId,
}: {
  userId: string;
}): Promise<UserDeactivationResponse> =>
  requestJson(
    `/api/host/users/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
    isUserDeactivationResponse,
  );

export const updateHostSettings = async ({
  currentCompanyId,
  companyId,
  companyName,
  hostDisplayName,
  hostLoginId,
  hostPin,
}: HostSettingsInput): Promise<HostBasicSettingsResult> => {
  const body: {
    currentCompanyId: string;
    companyId?: string;
    companyName?: string;
    hostDisplayName?: string;
    hostLoginId?: string;
    hostPin?: string;
  } = { currentCompanyId };
  if (companyId !== undefined) body.companyId = companyId;
  if (companyName !== undefined) body.companyName = companyName;
  if (hostDisplayName !== undefined) body.hostDisplayName = hostDisplayName;
  if (hostLoginId !== undefined) body.hostLoginId = hostLoginId;
  const normalizedHostPin = hostPin?.trim();
  if (normalizedHostPin) body.hostPin = normalizedHostPin;
  const payload = await requestJson(
    '/api/host/settings',
    {
      method: 'PATCH',
      body,
    },
    isHostSettingsResponse,
  );
  return { session: payload.session };
};

export const updateHostBreakSettings = async ({
  companyId,
  breakInputMode,
  breakPresetMinutes,
}: {
  companyId: string;
  breakInputMode: BreakInputMode;
  breakPresetMinutes?: string;
}): Promise<HostBreakSettingsResult> => {
  const body: {
    companyId: string;
    breakInputMode: BreakInputMode;
    breakPresetMinutes?: string;
  } = { companyId, breakInputMode };
  if (breakPresetMinutes !== undefined)
    body.breakPresetMinutes = breakPresetMinutes;
  const payload = await requestJson(
    '/api/host/break-settings',
    {
      method: 'PATCH',
      body,
    },
    isBreakSettingsResponse,
  );
  return payload.settings;
};

export const updateHostClosingDaySettings = async ({
  companyId,
  closingDay,
}: {
  companyId: string;
  closingDay: unknown;
}): Promise<HostClosingDaySettingsResult> => {
  const payload = await requestJson(
    '/api/host/closing-day-settings',
    {
      method: 'PATCH',
      body: { companyId, closingDay },
    },
    isClosingDaySettingsResponse,
  );
  return payload.settings;
};

export const updateHostTimeRoundingSettings = async ({
  companyId,
  timeRoundingMinutes,
}: {
  companyId: string;
  timeRoundingMinutes: number;
}): Promise<HostTimeRoundingSettingsResult> => {
  const payload = await requestJson(
    '/api/host/time-rounding-settings',
    {
      method: 'PATCH',
      body: { companyId, timeRoundingMinutes },
    },
    isTimeRoundingSettingsResponse,
  );
  return payload.settings;
};

export const updateHostOvertimeSettings = async ({
  companyId,
  overtimeStartTime,
  effectiveFrom,
}: {
  companyId: string;
  overtimeStartTime: string;
  effectiveFrom: string;
}): Promise<HostOvertimeSettingsResult> => {
  const payload = await requestJson(
    '/api/host/overtime-settings',
    {
      method: 'PATCH',
      body: { companyId, overtimeStartTime, effectiveFrom },
    },
    isOvertimeSettingsResponse,
  );
  return payload.settings;
};
