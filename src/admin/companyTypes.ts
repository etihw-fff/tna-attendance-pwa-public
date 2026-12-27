import { z } from 'zod';
import {
  COMPANY_ID_MAX_LENGTH,
  COMPANY_ID_PATTERN,
  COMPANY_NAME_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  LOGIN_NAME_MAX_LENGTH,
  LOGIN_NAME_MIN_LENGTH,
  LOGIN_NAME_PATTERN,
  createDisplayNameKeyText,
  createLoginNameKeyText,
  normalizeCompanyIdText,
  normalizeCompanyNameText,
  normalizeDisplayNameText,
  normalizeLoginNameText,
} from '../utils/identityNormalization';
import { COMPANY_PLAN_CODES } from '../utils/companyPlans';
import { PIN_LENGTH, PIN_PATTERN } from '../utils/pinContract';

export type {
  AdminCompanyDeleteResponse,
  AdminCompanyDetail,
  AdminCompanyResponse,
  AdminNewCompanyResponse,
} from './companyContracts';

const normalizeCompanyId = normalizeCompanyIdText;
const normalizeCompanyName = normalizeCompanyNameText;
const normalizeDisplayName = normalizeDisplayNameText;
const normalizeLoginName = normalizeLoginNameText;

const createAdminHostDisplayNameKey = (value: string): string =>
  createDisplayNameKeyText(value);

const createAdminHostLoginNameKey = (value: string): string =>
  createLoginNameKeyText(value);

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

const hostLoginNameFormSchema = z
  .string()
  .transform(normalizeLoginName)
  .pipe(
    z
      .string()
      .min(1, 'host user名を入力してください')
      .min(
        LOGIN_NAME_MIN_LENGTH,
        `host user名は${LOGIN_NAME_MIN_LENGTH}〜${LOGIN_NAME_MAX_LENGTH}文字で入力してください`,
      )
      .max(
        LOGIN_NAME_MAX_LENGTH,
        `host user名は${LOGIN_NAME_MIN_LENGTH}〜${LOGIN_NAME_MAX_LENGTH}文字で入力してください`,
      )
      .regex(
        LOGIN_NAME_PATTERN,
        'host user名は文字・数字・ハイフン・アンダーバーで入力してください',
      ),
  );

const adminHostFormRowSchema = z.object({
  rowKey: z.string().min(1),
  id: z.string().trim(),
  displayName: z.string(),
  loginName: z.string(),
  pin: z.string(),
  isActive: z.boolean(),
  deactivate: z.boolean(),
});

const adminNewHostFormRowSchema = adminHostFormRowSchema.extend({
  displayName: hostDisplayNameFormSchema,
  loginName: hostLoginNameFormSchema,
  pin: z
    .string()
    .trim()
    .regex(PIN_PATTERN, `host PINは${PIN_LENGTH}桁で入力してください`),
});

const adminEditHostFormRowSchema = adminHostFormRowSchema
  .extend({
    displayName: hostDisplayNameFormSchema,
    loginName: hostLoginNameFormSchema,
    pin: z.string().trim(),
  })
  .superRefine((host, context) => {
    if (!host.id && !host.pin) {
      context.addIssue({
        code: 'custom',
        path: ['pin'],
        message: 'host PINを入力してください',
      });
      return;
    }
    if (host.pin && !PIN_PATTERN.test(host.pin)) {
      context.addIssue({
        code: 'custom',
        path: ['pin'],
        message: `host PINは${PIN_LENGTH}桁で入力してください`,
      });
    }
  });

type ComparableHost = {
  id: string;
  displayName: string;
  loginName: string;
  isActive: boolean;
  deactivate: boolean;
};

const addDuplicateHostIssues = (
  hosts: readonly ComparableHost[],
  context: z.RefinementCtx,
): void => {
  const displayNames = new Map<string, number>();
  const loginNames = new Map<string, number>();

  hosts.forEach((host, index) => {
    if ((host.id && !host.isActive) || host.deactivate) return;

    const displayNameKey = createAdminHostDisplayNameKey(host.displayName);
    const loginNameKey = createAdminHostLoginNameKey(host.loginName);
    const previousDisplayNameIndex = displayNames.get(displayNameKey);
    const previousLoginNameIndex = loginNames.get(loginNameKey);

    if (previousDisplayNameIndex !== undefined) {
      context.addIssue({
        code: 'custom',
        path: [index, 'displayName'],
        message: '同じhost表示名が入力されています',
      });
    } else {
      displayNames.set(displayNameKey, index);
    }

    if (previousLoginNameIndex !== undefined) {
      context.addIssue({
        code: 'custom',
        path: [index, 'loginName'],
        message: '同じhost user名が入力されています',
      });
    } else {
      loginNames.set(loginNameKey, index);
    }
  });
};

const adminEditHostsFormSchema = z
  .array(adminEditHostFormRowSchema)
  .superRefine(addDuplicateHostIssues);
const adminNewHostsFormSchema = z
  .array(adminNewHostFormRowSchema)
  .min(1, 'hostを1人以上追加してください')
  .superRefine(addDuplicateHostIssues);

export const adminCompanyEditFormSchema = z.object({
  name: companyNameFormSchema,
  planCode: z.enum(COMPANY_PLAN_CODES),
  closingDayEnabled: z.boolean(),
  timeRoundingEnabled: z.boolean(),
  overtimeFeatureEnabled: z.boolean(),
  hosts: adminEditHostsFormSchema,
});

export const adminNewCompanyFormSchema = z.object({
  companyId: companyIdFormSchema,
  name: companyNameFormSchema,
  planCode: z.enum(COMPANY_PLAN_CODES),
  closingDayEnabled: z.boolean(),
  timeRoundingEnabled: z.boolean(),
  overtimeFeatureEnabled: z.boolean(),
  hosts: adminNewHostsFormSchema,
});

export type AdminHostFormRow = z.infer<typeof adminHostFormRowSchema>;
export type AdminCompanyEditForm = z.infer<typeof adminCompanyEditFormSchema>;
export type AdminNewCompanyForm = z.infer<typeof adminNewCompanyFormSchema>;
