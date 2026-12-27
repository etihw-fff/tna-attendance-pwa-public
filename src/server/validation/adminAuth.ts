import { z } from 'zod';
import { ApiError } from '../http';
import {
  ADMIN_TOTP_DIGITS,
  ADMIN_TOTP_PATTERN,
} from '../../utils/adminTotpContract';

export const adminLoginRequestBodySchema = z
  .object({
    password: z.string().min(1),
    mfaCode: z.string(),
    recoveryCode: z.string(),
  })
  .strict();

export const adminOperationVerificationRequestBodySchema = z
  .object({
    adminPassword: z.string().min(1),
    mfaCode: z.string().regex(ADMIN_TOTP_PATTERN),
  })
  .strict();

export const adminPasswordChangeRequestBodySchema = z
  .object({
    adminPassword: z.string(),
    newPassword: z.string(),
    mfaCode: z.string(),
  })
  .strict();

export const adminSessionsActionRequestBodySchema = z
  .object({
    action: z.literal('logout_others'),
  })
  .strict();

export const adminSessionRevokeRequestBodySchema = z
  .object({
    sessionId: z.string().min(1),
  })
  .strict();

export const adminOperationsRequestBodySchema = z
  .object({
    action: z.literal('run_maintenance'),
    adminPassword: z.string(),
    mfaCode: z.string(),
  })
  .strict();

export const parseAdminOperationVerificationBody = (
  value: unknown,
): z.output<typeof adminOperationVerificationRequestBodySchema> => {
  const result = adminOperationVerificationRequestBodySchema.safeParse(value);
  if (result.success) return result.data;

  const passwordInvalid = result.error.issues.some(
    (issue) => issue.path[0] === 'adminPassword',
  );
  if (passwordInvalid) {
    throw new ApiError(
      400,
      'Adminパスワードを入力してください',
      'admin_operation_password_required',
    );
  }

  throw new ApiError(
    400,
    `Authenticatorの${ADMIN_TOTP_DIGITS}桁コードを入力してください`,
    'admin_operation_mfa_required',
  );
};
