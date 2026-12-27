import { assertAdminSchemaReady } from '../db/adminSchema';
import { readRequiredDbNonEmptyString } from '../db/rowValues';
import { ApiError } from '../http';
import type { DbExecutor } from '../db/types';

const ADMIN_PASSWORD_SETTING_KEY = 'admin_password_hash';

export const readAdminPasswordHashAfterSchemaReady = async (
  db: DbExecutor,
): Promise<string> => {
  const result = await db.execute({
    sql: 'SELECT value FROM admin_settings WHERE key = ? LIMIT 1',
    args: [ADMIN_PASSWORD_SETTING_KEY],
  });
  const row = result.rows[0];
  if (!row)
    throw new ApiError(
      401,
      '管理者パスワードが設定されていません',
      'admin_password_not_configured',
    );
  return readRequiredDbNonEmptyString(row.value, 'admin_settings.value');
};

export const readAdminPasswordHash = async (
  db: DbExecutor,
): Promise<string> => {
  await assertAdminSchemaReady(db);
  return readAdminPasswordHashAfterSchemaReady(db);
};
