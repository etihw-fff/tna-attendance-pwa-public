import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DbExecutor, DbSchemaDefinitions } from './types';

const projectRoot = process.cwd();
const schemaDefinitionsCache = new Map<string, DbSchemaDefinitions>();

const splitSqlStatements = (sqlText: string): string[] =>
  sqlText
    .split(/;\s*(?:\n|$)/u)
    .map((statement) => statement.trim())
    .filter(Boolean);

export const readSchemaSql = async (name: string): Promise<string> => {
  const filePath = path.join(projectRoot, 'db', 'schema', name);
  return readFile(filePath, 'utf8');
};

export const readSchemaDefinitions = async (
  name: string,
): Promise<DbSchemaDefinitions> => {
  const cached = schemaDefinitionsCache.get(name);
  if (cached) return cached;
  const statements = splitSqlStatements(await readSchemaSql(name));
  const tables: Record<string, string> = {};
  const indexes: Record<string, string> = {};
  for (const statement of statements) {
    const tableMatch = statement.match(
      /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([A-Za-z_][A-Za-z0-9_]*)\b/iu,
    );
    if (tableMatch?.[1]) {
      tables[tableMatch[1]] = statement;
      continue;
    }
    const indexMatch = statement.match(
      /^CREATE\s+(?:UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\s+([A-Za-z_][A-Za-z0-9_]*)\b/iu,
    );
    if (indexMatch?.[1]) indexes[indexMatch[1]] = statement;
  }
  const definitions: DbSchemaDefinitions = Object.freeze({
    tables: Object.freeze(tables),
    indexes: Object.freeze(indexes),
  });
  schemaDefinitionsCache.set(name, definitions);
  return definitions;
};

export const runSqlScript = async (
  db: DbExecutor,
  sqlText: string,
): Promise<void> => {
  for (const statement of splitSqlStatements(sqlText)) {
    await db.execute(statement);
  }
};
