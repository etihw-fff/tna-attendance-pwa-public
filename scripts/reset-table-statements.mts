import { readSchemaDefinitions } from '../src/server/db/schema';

const RETIRED_MANAGEMENT_TABLE_NAMES = [
  'company_id_migrations',
  'company_id_reservations',
  'internal_operation_markers',
] as const;

const withForeignKeysDisabled = (tableNames: readonly string[]): string[] => [
  'PRAGMA foreign_keys = OFF',
  ...tableNames.map((tableName) => `DROP TABLE IF EXISTS ${tableName}`),
  'PRAGMA foreign_keys = ON',
];

const readResetStatements = async (
  schemaName: string,
  retiredTableNames: readonly string[] = [],
): Promise<string[]> => {
  const schema = await readSchemaDefinitions(schemaName);
  const tableNames = [
    ...Object.keys(schema.tables),
    ...retiredTableNames.filter(
      (tableName) =>
        !Object.prototype.hasOwnProperty.call(schema.tables, tableName),
    ),
  ];
  return withForeignKeysDisabled(tableNames);
};

export const readAdminResetStatements = (): Promise<string[]> =>
  readResetStatements('admin.sql');

export const readManagementResetStatements = (): Promise<string[]> =>
  readResetStatements('management.sql', RETIRED_MANAGEMENT_TABLE_NAMES);
