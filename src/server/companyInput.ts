import { z } from 'zod';
import { ApiError } from './http';
import {
  COMPANY_ID_MAX_LENGTH,
  COMPANY_ID_PATTERN,
  COMPANY_NAME_MAX_LENGTH,
  normalizeCompanyIdText,
  normalizeCompanyNameText,
} from '../utils/identityNormalization';

const companyIdSchema = z
  .string()
  .max(COMPANY_ID_MAX_LENGTH)
  .regex(COMPANY_ID_PATTERN);

export const normalizeCompanyId = (value: unknown): string =>
  normalizeCompanyIdText(String(value || ''));
const normalizeCompanyName = (value: unknown): string =>
  normalizeCompanyNameText(String(value || ''));

export const assertValidCompanyId = (
  value: unknown,
  { required = true }: { required?: boolean } = {},
): string => {
  const companyId = normalizeCompanyId(value);
  if (!companyId) {
    if (!required) return companyId;
    throw new ApiError(400, 'companyIdが必要です', 'company_id_required');
  }
  if (!companyIdSchema.safeParse(companyId).success) {
    throw new ApiError(
      400,
      `companyIdは${COMPANY_ID_MAX_LENGTH}文字以内の半角英小文字・数字・ハイフンで入力してください`,
      'invalid_company_id',
    );
  }
  return companyId;
};

export const assertValidCompanyName = (value: unknown): string => {
  const name = normalizeCompanyName(value);
  if (!name)
    throw new ApiError(
      400,
      '会社名を入力してください',
      'company_name_required',
    );
  if (name.length > COMPANY_NAME_MAX_LENGTH) {
    throw new ApiError(
      400,
      `会社名は${COMPANY_NAME_MAX_LENGTH}文字以内で入力してください`,
      'company_name_too_long',
    );
  }
  return name;
};
