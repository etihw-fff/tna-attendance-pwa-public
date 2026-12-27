import { z } from 'zod';
import {
  ADMIN_TOTP_DIGITS,
  ADMIN_TOTP_PATTERN,
} from '../../../utils/adminTotpContract';
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
} from '../../../admin/passwordPolicy';

export const adminPasswordChangeFormSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, '現在のパスワードを入力してください')
      .max(
        ADMIN_PASSWORD_MAX_LENGTH,
        `現在のパスワードは${ADMIN_PASSWORD_MAX_LENGTH}文字以内で入力してください`,
      ),
    newPassword: z
      .string()
      .min(
        ADMIN_PASSWORD_MIN_LENGTH,
        `新しいパスワードは${ADMIN_PASSWORD_MIN_LENGTH}文字以上で入力してください`,
      )
      .max(
        ADMIN_PASSWORD_MAX_LENGTH,
        `新しいパスワードは${ADMIN_PASSWORD_MAX_LENGTH}文字以内で入力してください`,
      ),
    confirmPassword: z.string(),
    mfaCode: z
      .string()
      .regex(
        ADMIN_TOTP_PATTERN,
        `Authenticatorの${ADMIN_TOTP_DIGITS}桁コードを入力してください`,
      ),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: '新しいパスワードと確認入力が一致していません',
  });

export type AdminPasswordChangeFormValues = z.infer<
  typeof adminPasswordChangeFormSchema
>;
