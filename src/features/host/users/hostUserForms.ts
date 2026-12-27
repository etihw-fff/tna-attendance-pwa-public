import { z } from 'zod';
import {
  DISPLAY_NAME_MAX_LENGTH,
  LOGIN_NAME_MAX_LENGTH,
  LOGIN_NAME_MIN_LENGTH,
  LOGIN_NAME_PATTERN,
  normalizeDisplayNameText,
  normalizeLoginNameText,
} from '../../../utils/identityNormalization';
import { PIN_LENGTH, PIN_PATTERN } from '../../../utils/pinContract';

const normalizeDisplayName = normalizeDisplayNameText;
const normalizeLoginName = normalizeLoginNameText;

const displayNameFormSchema = z
  .string()
  .transform(normalizeDisplayName)
  .pipe(
    z
      .string()
      .min(1, '表示名を入力してください')
      .max(
        DISPLAY_NAME_MAX_LENGTH,
        `表示名は${DISPLAY_NAME_MAX_LENGTH}文字以内で入力してください`,
      ),
  );

const loginNameFormSchema = z
  .string()
  .transform(normalizeLoginName)
  .pipe(
    z
      .string()
      .min(1, 'user名を入力してください')
      .min(
        LOGIN_NAME_MIN_LENGTH,
        `user名は${LOGIN_NAME_MIN_LENGTH}〜${LOGIN_NAME_MAX_LENGTH}文字で入力してください`,
      )
      .max(
        LOGIN_NAME_MAX_LENGTH,
        `user名は${LOGIN_NAME_MIN_LENGTH}〜${LOGIN_NAME_MAX_LENGTH}文字で入力してください`,
      )
      .regex(
        LOGIN_NAME_PATTERN,
        'user名は文字・数字・ハイフン・アンダーバーで入力してください',
      ),
  );

export const hostUserCreateFormSchema = z.object({
  displayName: displayNameFormSchema,
  loginName: loginNameFormSchema,
  pin: z
    .string()
    .trim()
    .regex(PIN_PATTERN, `${PIN_LENGTH}桁のPINを入力してください`),
});

export const hostUserEditFormSchema = z.object({
  displayName: displayNameFormSchema,
  loginName: loginNameFormSchema,
  pin: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || PIN_PATTERN.test(value),
      `PINを変更する場合は${PIN_LENGTH}桁で入力してください`,
    ),
});

export type HostUserCreateFormValues = z.infer<typeof hostUserCreateFormSchema>;
export type HostUserEditFormValues = z.infer<typeof hostUserEditFormSchema>;

export const isHostUserEditPinReadyForVerification = (
  values: HostUserEditFormValues,
): boolean => {
  const parsed = hostUserEditFormSchema.safeParse(values);
  return parsed.success && parsed.data.pin !== '';
};
