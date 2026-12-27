import { createClient } from '@tursodatabase/serverless/compat';
import { getRequiredEnv } from '../env';
import { assertCoreDbUrlsAreSeparated } from './guards';

let managementClient: ReturnType<typeof createClient> | null = null;

export const getManagementDb = (): ReturnType<typeof createClient> => {
  if (managementClient) return managementClient;
  assertCoreDbUrlsAreSeparated();
  managementClient = createClient({
    url: getRequiredEnv('TURSO_MANAGEMENT_DB_URL'),
    authToken: getRequiredEnv('TURSO_MANAGEMENT_DB_AUTH_TOKEN'),
  });
  return managementClient;
};
