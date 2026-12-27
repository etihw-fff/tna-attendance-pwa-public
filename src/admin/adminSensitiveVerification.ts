import { z } from 'zod';
import {
  ADMIN_TOTP_DIGITS,
  ADMIN_TOTP_PATTERN,
} from '../utils/adminTotpContract';

export const adminSensitiveVerificationSchema = z.object({
  adminPassword: z.string().min(1, 'Adminパスワードを入力してください'),
  mfaCode: z
    .string()
    .regex(
      ADMIN_TOTP_PATTERN,
      `Authenticatorの${ADMIN_TOTP_DIGITS}桁コードを入力してください`,
    ),
});

export type AdminSensitiveVerificationValues = z.infer<
  typeof adminSensitiveVerificationSchema
>;
