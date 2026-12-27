import { z } from 'zod';
import {
  COMPANY_ID_MAX_LENGTH,
  COMPANY_ID_PATTERN,
  COMPANY_NAME_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  LOGIN_NAME_MAX_LENGTH,
  LOGIN_NAME_MIN_LENGTH,
  LOGIN_NAME_PATTERN,
  normalizeCompanyIdText,
  normalizeCompanyNameText,
  normalizeDisplayNameText,
  normalizeLoginNameText,
} from '../../../utils/identityNormalization';
import {
  BREAK_INPUT_MODES,
  parseBreakPresetMinutesInput,
  shouldAllowPresetBreakInput,
} from '../../../utils/breakSettings';
import { validateOvertimeStartTime } from '../../../utils/overtimeSettings';
import { isTimeRoundingMinutes } from '../../../utils/timeRounding';
import { PIN_LENGTH, PIN_PATTERN } from '../../../utils/pinContract';

const normalizeCompanyId = normalizeCompanyIdText;
const normalizeCompanyName = normalizeCompanyNameText;
const normalizeDisplayName = normalizeDisplayNameText;
const normalizeLoginName = normalizeLoginNameText;

const companyIdFormSchema = z
  .string()
  .transform(normalizeCompanyId)
  .pipe(
    z
      .string()
      .min(1, '会社IDを入力してください')
      .max(
        COMPANY_ID_MAX_LENGTH,
        `会社IDは${COMPANY_ID_MAX_LENGTH}文字以内で入力してください`,
      )
      .regex(
        COMPANY_ID_PATTERN,
        '会社IDは半角英小文字・数字・ハイフンで入力してください',
      ),
  );

const companyNameFormSchema = z
  .string()
  .transform(normalizeCompanyName)
  .pipe(
    z
      .string()
      .min(1, '会社名を入力してください')
      .max(
        COMPANY_NAME_MAX_LENGTH,
        `会社名は${COMPANY_NAME_MAX_LENGTH}文字以内で入力してください`,
      ),
  );

const hostDisplayNameFormSchema = z
  .string()
  .transform(normalizeDisplayName)
  .pipe(
    z
      .string()
      .min(1, 'host表示名を入力してください')
      .max(
        DISPLAY_NAME_MAX_LENGTH,
        `host表示名は${DISPLAY_NAME_MAX_LENGTH}文字以内で入力してください`,
      ),
  );

const hostLoginIdFormSchema = z
  .string()
  .transform(normalizeLoginName)
  .pipe(
    z
      .string()
      .min(1, 'hostログインIDを入力してください')
      .min(
        LOGIN_NAME_MIN_LENGTH,
        `hostログインIDは${LOGIN_NAME_MIN_LENGTH}〜${LOGIN_NAME_MAX_LENGTH}文字で入力してください`,
      )
      .max(
        LOGIN_NAME_MAX_LENGTH,
        `hostログインIDは${LOGIN_NAME_MIN_LENGTH}〜${LOGIN_NAME_MAX_LENGTH}文字で入力してください`,
      )
      .regex(
        LOGIN_NAME_PATTERN,
        'hostログインIDは文字・数字・ハイフン・アンダーバーで入力してください',
      ),
  );

const optionalHostPinFormSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || PIN_PATTERN.test(value),
    `host PINを変更する場合は${PIN_LENGTH}桁で入力してください`,
  );

export const hostBasicSettingsFormSchema = z.object({
  companyId: companyIdFormSchema,
  companyName: companyNameFormSchema,
  hostDisplayName: hostDisplayNameFormSchema,
  hostLoginId: hostLoginIdFormSchema,
  hostPin: optionalHostPinFormSchema,
});

export type HostBasicSettingsFormValues = z.infer<
  typeof hostBasicSettingsFormSchema
>;

export const hostClosingDaySettingsFormSchema = z.object({
  closingDay: z.string(),
});

export type HostClosingDaySettingsFormValues = z.infer<
  typeof hostClosingDaySettingsFormSchema
>;

export const hostTimeRoundingSettingsFormSchema = z.object({
  timeRoundingMinutes: z.string().refine(isTimeRoundingMinutes, {
    message: '勤怠記録の単位は1〜60分で指定してください',
  }),
});

export type HostTimeRoundingSettingsFormValues = z.infer<
  typeof hostTimeRoundingSettingsFormSchema
>;

export const hostBreakSettingsFormSchema = z
  .object({
    mode: z.enum(BREAK_INPUT_MODES),
    presetText: z.string(),
  })
  .superRefine((values, context) => {
    if (!shouldAllowPresetBreakInput(values.mode)) return;
    if (parseBreakPresetMinutesInput(values.presetText)) return;
    context.addIssue({
      code: 'custom',
      path: ['presetText'],
      message: '休憩時間の選択肢は0〜480分の整数で入力してください',
    });
  });

export type HostBreakSettingsFormValues = z.infer<
  typeof hostBreakSettingsFormSchema
>;

export const hostOvertimeSettingsFormSchema = z.object({
  startTime: z.string().refine((value) => !validateOvertimeStartTime(value), {
    message: '残業開始時刻を正しく入力してください',
  }),
  effectiveFrom: z.string().min(1, '適用開始日を入力してください'),
});

export type HostOvertimeSettingsFormValues = z.infer<
  typeof hostOvertimeSettingsFormSchema
>;
