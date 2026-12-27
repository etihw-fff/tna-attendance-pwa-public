import { ApiError } from './http';
import { readRequiredDbInteger } from './db/rowValues';
import type { DbExecutor } from './db/types';

export const readActiveCompanyUserCount = async (
  db: DbExecutor,
  companyId: string,
): Promise<number> => {
  const result = await db.execute({
    sql: 'SELECT COUNT(*) AS count FROM users WHERE company_id = ? AND is_active = 1',
    args: [companyId],
  });
  const row = result.rows[0];
  if (!row)
    throw new Error(
      'Database row invariant violation: users.active_count row is required',
    );
  return readRequiredDbInteger(row.count, 'users.active_count');
};

export const assertCompanyUserExists = async (
  db: DbExecutor,
  { companyId, userId }: { companyId: string; userId: string },
): Promise<void> => {
  const result = await db.execute({
    sql: 'SELECT id FROM users WHERE id = ? AND company_id = ? LIMIT 1',
    args: [userId, companyId],
  });
  if (!result.rows[0])
    throw new ApiError(404, 'userが見つかりません', 'user_not_found');
};
