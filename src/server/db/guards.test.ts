import {
  ADMIN_TABLE_NAMES,
  MANAGEMENT_TABLE_NAMES,
  assertCoreDbUrlsAreSeparated,
  assertRequiredIndexes,
  assertRequiredTableDefinitions,
  findMatchingTables,
  normalizeDbUrlForCompare,
} from './guards';

describe('database guards', () => {
  test('normalizes database URLs for exact comparison', () => {
    expect(normalizeDbUrlForCompare(' libsql://example.turso.io/// ')).toBe(
      'libsql://example.turso.io',
    );
  });

  test('core database separation rejects only the same configured database URL', () => {
    const previousAdminUrl = process.env.TURSO_ADMIN_DB_URL;
    const previousManagementUrl = process.env.TURSO_MANAGEMENT_DB_URL;
    try {
      process.env.TURSO_ADMIN_DB_URL = 'libsql://management-tools.turso.io';
      process.env.TURSO_MANAGEMENT_DB_URL = 'libsql://admin-tools.turso.io';
      expect(() => assertCoreDbUrlsAreSeparated()).not.toThrow();

      process.env.TURSO_MANAGEMENT_DB_URL =
        'libsql://management-tools.turso.io';
      expect(() => assertCoreDbUrlsAreSeparated()).toThrow(
        'must point to different databases',
      );
    } finally {
      if (previousAdminUrl === undefined) delete process.env.TURSO_ADMIN_DB_URL;
      else process.env.TURSO_ADMIN_DB_URL = previousAdminUrl;
      if (previousManagementUrl === undefined)
        delete process.env.TURSO_MANAGEMENT_DB_URL;
      else process.env.TURSO_MANAGEMENT_DB_URL = previousManagementUrl;
    }
  });

  test('finds expected table intersections without reordering definitions', () => {
    expect(
      findMatchingTables(
        ['admin_sessions', 'companies', 'users'],
        ADMIN_TABLE_NAMES,
      ),
    ).toEqual(['admin_sessions']);
    expect(
      findMatchingTables(
        ['admin_sessions', 'companies', 'users'],
        MANAGEMENT_TABLE_NAMES,
      ),
    ).toEqual(['companies', 'users']);
  });

  test('table definition comparison ignores IF NOT EXISTS and formatting only', () => {
    expect(() =>
      assertRequiredTableDefinitions(
        [
          {
            name: 'companies',
            sql: 'CREATE TABLE companies (id TEXT PRIMARY KEY)',
          },
        ],
        {
          companies:
            'CREATE TABLE IF NOT EXISTS companies (id TEXT PRIMARY KEY)',
        },
        (name, reason) => `${reason}:${name}`,
      ),
    ).not.toThrow();

    expect(() =>
      assertRequiredTableDefinitions(
        [{ name: 'companies', sql: 'CREATE TABLE companies (id TEXT)' }],
        { companies: 'CREATE TABLE companies (id TEXT PRIMARY KEY)' },
        (name, reason) => `${reason}:${name}`,
      ),
    ).toThrow('invalid:companies');
  });

  test('table definition comparison preserves quoted literal semantics', () => {
    expect(() =>
      assertRequiredTableDefinitions(
        [
          {
            name: 'companies',
            sql: "CREATE TABLE companies (status TEXT CHECK (status = 'ACTIVE'))",
          },
        ],
        {
          companies:
            "create table if not exists companies(status text check(status='active'))",
        },
        (name, reason) => `${reason}:${name}`,
      ),
    ).toThrow('invalid:companies');
  });

  test('index definition comparison preserves uniqueness and indexed columns', () => {
    expect(() =>
      assertRequiredIndexes(
        [
          {
            name: 'uq_users_login',
            sql: 'CREATE UNIQUE INDEX uq_users_login ON users(login_key)',
          },
        ],
        {
          uq_users_login:
            'CREATE UNIQUE INDEX IF NOT EXISTS uq_users_login ON users(login_key)',
        },
        (name, reason) => `${reason}:${name}`,
      ),
    ).not.toThrow();

    expect(() =>
      assertRequiredIndexes(
        [
          {
            name: 'uq_users_login',
            sql: 'CREATE INDEX uq_users_login ON users(id)',
          },
        ],
        {
          uq_users_login:
            'CREATE UNIQUE INDEX uq_users_login ON users(login_key)',
        },
        (name, reason) => `${reason}:${name}`,
      ),
    ).toThrow('invalid:uq_users_login');
  });
});
