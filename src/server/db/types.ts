import { createClient } from '@tursodatabase/serverless/compat';

export type DbClient = ReturnType<typeof createClient>;
export type DbTransaction = Awaited<ReturnType<DbClient['transaction']>>;
export type DbExecutor = Pick<DbClient, 'execute'>;
export type DbTransactionalClient = Pick<DbClient, 'execute' | 'transaction'>;
export type DbTableDefinition = { name: string; sql: string };
export type DbSchemaDefinitions = {
  readonly tables: Readonly<Record<string, string>>;
  readonly indexes: Readonly<Record<string, string>>;
};
