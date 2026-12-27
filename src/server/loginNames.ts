import { ApiError } from './http';
import type { DbExecutor } from './db/types';
import { SESSION_ACTOR_TYPES } from '../utils/runtimeContracts';
import type { SessionActorType } from '../utils/runtimeContracts';
import {
  readRequiredDbEnum,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import {
  DISPLAY_NAME_MAX_LENGTH,
  LOGIN_NAME_MAX_LENGTH,
  LOGIN_NAME_MIN_LENGTH,
  LOGIN_NAME_PATTERN,
  createDisplayNameKeyText,
  createLoginNameKeyText,
  normalizeDisplayNameText,
  normalizeLoginNameText,
} from '../utils/identityNormalization';

const readStringInput = (value: unknown): string =>
  typeof value === 'string' ? value : '';

export const normalizeDisplayName = (value: unknown): string =>
  normalizeDisplayNameText(readStringInput(value));
export const createDisplayNameKey = (value: unknown): string =>
  createDisplayNameKeyText(readStringInput(value));
export const normalizeLoginName = (value: unknown): string =>
  normalizeLoginNameText(readStringInput(value));
export const createLoginKey = (value: unknown): string =>
  createLoginNameKeyText(readStringInput(value));

export const assertValidDisplayName = (
  displayName: string,
  { label = '表示名' }: { label?: string } = {},
): void => {
  if (!displayName)
    throw new ApiError(
      400,
      `${label}を入力してください`,
      'display_name_required',
    );
  if (displayName.length > DISPLAY_NAME_MAX_LENGTH)
    throw new ApiError(
      400,
      `${label}は${DISPLAY_NAME_MAX_LENGTH}文字以内で入力してください`,
      'display_name_too_long',
    );
};

type LoginNameValidationOptions = {
  label?: string;
  requiredCode?: string;
  invalidLengthCode?: string;
  invalidCode?: string;
};

export const assertValidLoginName = (
  loginName: string,
  {
    label = 'user名',
    requiredCode = 'login_name_required',
    invalidLengthCode = 'invalid_login_name_length',
    invalidCode = 'invalid_login_name',
  }: LoginNameValidationOptions = {},
): void => {
  if (!loginName)
    throw new ApiError(400, `${label}を入力してください`, requiredCode);
  if (
    loginName.length < LOGIN_NAME_MIN_LENGTH ||
    loginName.length > LOGIN_NAME_MAX_LENGTH
  )
    throw new ApiError(
      400,
      `${label}は${LOGIN_NAME_MIN_LENGTH}〜${LOGIN_NAME_MAX_LENGTH}文字で入力してください`,
      invalidLengthCode,
    );
  if (!LOGIN_NAME_PATTERN.test(loginName))
    throw new ApiError(
      400,
      `${label}は文字・数字・ハイフン・アンダーバーで入力してください`,
      invalidCode,
    );
};

export type LoginNameOwner = {
  actorType: SessionActorType;
  actorId: string;
  companyId: string;
};

export const readLoginNameOwner = async (
  db: DbExecutor,
  loginKey: string,
): Promise<LoginNameOwner | null> => {
  const result = await db.execute({
    sql: 'SELECT actor_type, actor_id, company_id FROM login_names WHERE login_key = ? LIMIT 1',
    args: [loginKey],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    actorType: readRequiredDbEnum(
      row.actor_type,
      'login_names.actor_type',
      SESSION_ACTOR_TYPES,
    ),
    actorId: readRequiredDbNonEmptyString(row.actor_id, 'login_names.actor_id'),
    companyId: readRequiredDbNonEmptyString(
      row.company_id,
      'login_names.company_id',
    ),
  };
};

export const assertLoginNameAvailable = async (
  db: DbExecutor,
  loginKey: string,
  {
    actorType = '',
    actorId = '',
    allowedCompanyId = '',
    message = 'このuser名は使用できません。別のuser名を入力してください。',
    code = 'login_name_exists',
  }: {
    actorType?: 'host' | 'user' | '';
    actorId?: string;
    allowedCompanyId?: string;
    message?: string;
    code?: string;
  } = {},
): Promise<void> => {
  const owner = await readLoginNameOwner(db, loginKey);
  if (!owner) return;
  const matchesActor =
    owner.actorType === actorType && owner.actorId === actorId;
  const matchesAllowedCompany =
    Boolean(allowedCompanyId) && owner.companyId === allowedCompanyId;
  if (!matchesActor && !matchesAllowedCompany)
    throw new ApiError(409, message, code);
};

export const deleteLoginNameOwner = async (
  db: DbExecutor,
  {
    actorType,
    actorId,
  }: {
    actorType: LoginNameOwner['actorType'];
    actorId: string;
  },
): Promise<number> => {
  const result = await db.execute({
    sql: 'DELETE FROM login_names WHERE actor_type = ? AND actor_id = ?',
    args: [actorType, actorId],
  });
  return result.rowsAffected;
};

export const createLoginNameInsertStatement = ({
  loginKey,
  actorType,
  actorId,
  companyId,
}: {
  loginKey: string;
  actorType: 'host' | 'user';
  actorId: string;
  companyId: string;
}) => ({
  sql: 'INSERT INTO login_names(login_key, actor_type, actor_id, company_id) VALUES(?, ?, ?, ?)',
  args: [loginKey, actorType, actorId, companyId],
});

export const createLoginNameUpsertStatement = ({
  loginKey,
  actorType,
  actorId,
  companyId,
}: {
  loginKey: string;
  actorType: 'host' | 'user';
  actorId: string;
  companyId: string;
}) => ({
  sql: `INSERT INTO login_names(login_key, actor_type, actor_id, company_id)
        VALUES(?, ?, ?, ?)
        ON CONFLICT(actor_type, actor_id) DO UPDATE SET
          login_key = excluded.login_key,
          company_id = excluded.company_id`,
  args: [loginKey, actorType, actorId, companyId],
});
