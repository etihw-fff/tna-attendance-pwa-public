import type { DbClient } from './types';

export const createTestDbClient = <T extends object>(
  overrides: T,
): DbClient & T => Object.assign(Object.create(null), overrides);
