import { z } from 'zod';
import {
  BREAK_INPUT_MODES,
  MAX_BREAK_MINUTES,
} from '../../utils/breakSettings';
import { COMPANY_PLAN_CODES } from '../../utils/companyPlans';
import { minutesFromClockTime } from '../../utils/clockTime';
import { isValidISOCalendarDate } from '../../utils/dateTime';
import { isClosingDay, isValidPeriod } from '../../utils/period';
import { isTimeRoundingMinutes } from '../../utils/timeRounding';

const nonEmptyStringSchema = z.string().min(1);
export const clockTimeSchema = z
  .string()
  .refine((value) => minutesFromClockTime(value, { trim: false }) !== null);
const dateSchema = z.string().refine(isValidISOCalendarDate);
export const periodSchema = z.string().refine(isValidPeriod);
export const timeRoundingMinutesSchema = z
  .number()
  .int()
  .refine(isTimeRoundingMinutes);
export const closingDaySchema = z
  .number()
  .int()
  .refine(isClosingDay)
  .nullable();
const breakMinutesSchema = z.number().int().min(0).max(MAX_BREAK_MINUTES);
const companyPlanCodeSchema = z.enum(COMPANY_PLAN_CODES);

export const overtimePolicySchema = z
  .object({
    companyId: nonEmptyStringSchema,
    effectiveFrom: dateSchema,
    overtimeEnabled: z.boolean(),
    overtimeStartTime: clockTimeSchema,
    revision: z.number().int().min(1),
  })
  .strict();

export const userSchema = z
  .object({
    id: nonEmptyStringSchema,
    companyId: nonEmptyStringSchema,
    displayName: nonEmptyStringSchema,
    loginName: nonEmptyStringSchema,
    isActive: z.boolean(),
    createdAt: z.number(),
    updatedAt: z.number(),
  })
  .strict();

export const attendanceRecordSchema = z
  .object({
    id: nonEmptyStringSchema,
    companyId: nonEmptyStringSchema,
    userId: nonEmptyStringSchema,
    date: dateSchema,
    clockIn: clockTimeSchema,
    clockOut: z.union([z.literal(''), clockTimeSchema]),
    breakMinutes: breakMinutesSchema,
    workMinutes: z.number().int().min(0),
    regularWorkMinutes: z.number().int().min(0),
    overtimeWorkMinutes: z.number().int().min(0),
    isIncomplete: z.boolean(),
    createdAt: z.number(),
    updatedAt: z.number(),
  })
  .strict();

export const companyPolicySchema = z
  .object({
    id: nonEmptyStringSchema,
    name: nonEmptyStringSchema,
    planCode: companyPlanCodeSchema,
    planLabel: nonEmptyStringSchema,
    userLimit: z.number().int().positive().nullable(),
    closingDayEnabled: z.boolean(),
    closingDay: closingDaySchema,
    timeRoundingEnabled: z.boolean(),
    timeRoundingMinutes: timeRoundingMinutesSchema,
    breakInputMode: z.enum(BREAK_INPUT_MODES),
    breakPresetMinutes: z.array(breakMinutesSchema),
    overtimeFeatureEnabled: z.boolean(),
    overtimeEnabled: z.boolean(),
    overtimeStartTime: clockTimeSchema,
    overtimePolicies: z.array(overtimePolicySchema),
  })
  .strict();

export const monthlyPeriodRangeSchema = z
  .object({
    companyId: nonEmptyStringSchema,
    period: periodSchema,
    start: dateSchema,
    endInclusive: dateSchema,
    endExclusive: dateSchema,
  })
  .strict();

export const monthlyLockSchema = monthlyPeriodRangeSchema
  .extend({
    lockedByHostId: nonEmptyStringSchema.nullable(),
    lockedAt: z.number(),
  })
  .strict();

const sessionCompanyFields = {
  companyId: nonEmptyStringSchema,
  companyName: nonEmptyStringSchema,
  companyClosingDayEnabled: z.boolean(),
  companyClosingDay: closingDaySchema,
  companyPlanCode: companyPlanCodeSchema,
  companyPlanLabel: nonEmptyStringSchema,
  companyTimeRoundingEnabled: z.boolean(),
  companyTimeRoundingMinutes: timeRoundingMinutesSchema,
  companyBreakInputMode: z.enum(BREAK_INPUT_MODES),
  companyBreakPresetMinutes: z.array(breakMinutesSchema),
  companyOvertimeFeatureEnabled: z.boolean(),
  companyOvertimeEnabled: z.boolean(),
  companyOvertimeStartTime: clockTimeSchema,
  companyOvertimePolicies: z.array(overtimePolicySchema),
};

const hostSessionSchema = z
  .object({
    role: z.literal('host'),
    hostId: nonEmptyStringSchema,
    displayName: nonEmptyStringSchema,
    loginName: nonEmptyStringSchema,
    ...sessionCompanyFields,
  })
  .strict();

const userSessionSchema = z
  .object({
    role: z.literal('user'),
    userId: nonEmptyStringSchema,
    displayName: nonEmptyStringSchema,
    ...sessionCompanyFields,
  })
  .strict();

const sessionPayloadSchema = z.discriminatedUnion('role', [
  hostSessionSchema,
  userSessionSchema,
]);

export const authSessionResponseSchema = z
  .object({
    ok: z.literal(true),
    session: sessionPayloadSchema,
  })
  .strict();

export type UserWire = z.infer<typeof userSchema>;
export type AttendanceRecordWire = z.infer<typeof attendanceRecordSchema>;
export type OvertimePolicyWire = z.infer<typeof overtimePolicySchema>;
export type CompanyPolicyWire = z.infer<typeof companyPolicySchema>;
export type MonthlyPeriodRangeWire = z.infer<typeof monthlyPeriodRangeSchema>;
export type MonthlyLockWire = z.infer<typeof monthlyLockSchema>;
export type HostSessionWire = z.infer<typeof hostSessionSchema>;
export type SessionPayloadWire = z.infer<typeof sessionPayloadSchema>;
export type AuthSessionResponseWire = z.infer<typeof authSessionResponseSchema>;
