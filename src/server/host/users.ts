import { openUserPin } from '../security/seal';
import {
  readRequiredDbBoolean,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import type { DbExecutor } from '../db/types';

type HostUserRow = Record<string, unknown> & {
  id?: unknown;
  company_id?: unknown;
  display_name?: unknown;
  login_name?: unknown;
  is_active?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
  pin_sealed?: unknown;
};
export type HostUser = {
  id: string;
  companyId: string;
  displayName: string;
  loginName: string;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
};

const logVisiblePinFailure = (row: HostUserRow, error: unknown): void => {
  console.error(
    JSON.stringify({
      event: 'host_user_pin_open_failed',
      userId: String(row.id || ''),
      error: error instanceof Error ? error.message : String(error),
    }),
  );
};

export const readVisiblePin = (row: HostUserRow): string => {
  try {
    return openUserPin(row.pin_sealed);
  } catch (error) {
    logVisiblePinFailure(row, error);
    return '';
  }
};

const serializeHostUser = (row: HostUserRow): HostUser => ({
  id: readRequiredDbNonEmptyString(row.id, 'users.id'),
  companyId: readRequiredDbNonEmptyString(row.company_id, 'users.company_id'),
  displayName: readRequiredDbNonEmptyString(
    row.display_name,
    'users.display_name',
  ),
  loginName: readRequiredDbNonEmptyString(row.login_name, 'users.login_name'),
  isActive: readRequiredDbBoolean(row.is_active, 'users.is_active'),
  createdAt: readRequiredDbInteger(row.created_at, 'users.created_at'),
  updatedAt: readRequiredDbInteger(row.updated_at, 'users.updated_at'),
});

export const readHostUsers = async (
  db: DbExecutor,
  companyId: string,
): Promise<HostUser[]> => {
  const result = await db.execute({
    sql: `SELECT id, company_id, display_name, login_name, is_active, created_at, updated_at
          FROM users
          WHERE company_id = ?
          ORDER BY is_active DESC, created_at ASC`,
    args: [companyId],
  });
  return result.rows.map(serializeHostUser);
};
