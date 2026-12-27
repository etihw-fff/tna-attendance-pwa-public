import { createClient } from '@tursodatabase/serverless/compat';
import { getRequiredEnv } from '../env';
import { assertCoreDbUrlsAreSeparated } from './guards';

let adminClient: ReturnType<typeof createClient> | null = null;

export const getAdminDb = (): ReturnType<typeof createClient> => {
  if (adminClient) return adminClient;
  assertCoreDbUrlsAreSeparated();
  adminClient = createClient({
    url: getRequiredEnv('TURSO_ADMIN_DB_URL'),
    authToken: getRequiredEnv('TURSO_ADMIN_DB_AUTH_TOKEN'),
  });
  return adminClient;
};
