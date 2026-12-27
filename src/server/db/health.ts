import type { DbExecutor } from './types';

export const assertDatabaseConnectionHealthy = async (
  db: DbExecutor,
): Promise<void> => {
  await db.execute({ sql: 'SELECT 1', args: [] });
};
