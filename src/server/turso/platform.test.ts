jest.mock('../security/seal', () => ({
  sealCompanyDbToken: (value: string) => `sealed:${value}`,
}));

import { createTestDbClient } from '../db/testClient';
import {
  buildCompanyDatabaseName,
  deleteTursoDatabase,
  provisionCompanyDatabase,
  rotateCompanyDatabaseAuthToken,
} from './platform';

const ORIGINAL_ENV = {
  platformToken: process.env.TURSO_PLATFORM_API_TOKEN,
  orgSlug: process.env.TURSO_ORG_SLUG,
  group: process.env.TURSO_DATABASE_GROUP,
  expiration: process.env.TURSO_DB_TOKEN_EXPIRATION,
  apiBaseUrl: process.env.TURSO_API_BASE_URL,
};
const originalFetchDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'fetch',
);

const installFetchMock = (value: unknown): void => {
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value,
  });
};

const restoreFetch = (): void => {
  if (originalFetchDescriptor) {
    Object.defineProperty(globalThis, 'fetch', originalFetchDescriptor);
    return;
  }
  Reflect.deleteProperty(globalThis, 'fetch');
};

type MockFetchResponse = {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
};

const mockResponse = (body: unknown, status = 200): MockFetchResponse => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
});

const restoreEnv = (key: string, value: string | undefined): void => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

const jsonResponse = (body: unknown, status = 200): MockFetchResponse =>
  mockResponse(body, status);

describe('Turso platform provider contract', () => {
  beforeEach(() => {
    process.env.TURSO_PLATFORM_API_TOKEN = 'test-platform-token';
    process.env.TURSO_ORG_SLUG = 'test-org';
    process.env.TURSO_DATABASE_GROUP = 'default';
    process.env.TURSO_DB_TOKEN_EXPIRATION = '30d';
    delete process.env.TURSO_API_BASE_URL;
  });

  afterEach(() => {
    restoreFetch();
    jest.restoreAllMocks();
  });

  afterAll(() => {
    restoreEnv('TURSO_PLATFORM_API_TOKEN', ORIGINAL_ENV.platformToken);
    restoreEnv('TURSO_ORG_SLUG', ORIGINAL_ENV.orgSlug);
    restoreEnv('TURSO_DATABASE_GROUP', ORIGINAL_ENV.group);
    restoreEnv('TURSO_DB_TOKEN_EXPIRATION', ORIGINAL_ENV.expiration);
    restoreEnv('TURSO_API_BASE_URL', ORIGINAL_ENV.apiBaseUrl);
  });

  test('builds a provider-safe company database name', () => {
    expect(buildCompanyDatabaseName('Company_ABC')).toBe('tna-company-abc');
    expect(buildCompanyDatabaseName('x'.repeat(100))).toHaveLength(64);
  });

  test('provisions from the documented database and token response shapes', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_000);
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          database: {
            Name: 'tna-db-123',
            Hostname: 'tna-db-123-test-org.turso.io',
            DbId: 'db-id-123',
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ jwt: 'database-token' }));
    installFetchMock(fetchMock);

    await expect(provisionCompanyDatabase('tna-db-123')).resolves.toEqual({
      dbName: 'tna-db-123',
      dbUrl: 'libsql://tna-db-123-test-org.turso.io',
      dbAuthToken: 'database-token',
      tokenExpiresAt: 1_000 + 30 * 24 * 60 * 60 * 1000,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('reconciles an ambiguous create outcome through the provider read endpoint', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(2_000);
    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('simulated network failure'))
      .mockResolvedValueOnce(
        jsonResponse({
          database: {
            Name: 'tna-db-123',
            Hostname: 'tna-db-123-test-org.turso.io',
            DbId: 'db-id-123',
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ jwt: 'database-token' }));
    installFetchMock(fetchMock);

    await expect(provisionCompanyDatabase('tna-db-123')).resolves.toMatchObject(
      {
        dbName: 'tna-db-123',
        dbUrl: 'libsql://tna-db-123-test-org.turso.io',
        dbAuthToken: 'database-token',
      },
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
      '/databases/tna-db-123',
    );
  });

  test('rejects a mismatched provider database identity and preserves cleanup identity', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse({
        database: {
          Name: 'different-db',
          Hostname: 'different-db-test-org.turso.io',
        },
      }),
    );
    installFetchMock(fetchMock);

    await expect(provisionCompanyDatabase('tna-db-123')).rejects.toMatchObject({
      status: 502,
      code: 'turso_database_payload_invalid',
      requestedDbName: 'tna-db-123',
      createdDbName: 'tna-db-123',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('rejects a non-remote provider database hostname', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse({
        database: {
          Name: 'tna-db-123',
          Hostname: 'file:/tmp/tna-db-123.db',
        },
      }),
    );
    installFetchMock(fetchMock);

    await expect(provisionCompanyDatabase('tna-db-123')).rejects.toMatchObject({
      code: 'turso_database_payload_invalid',
      createdDbName: 'tna-db-123',
    });
  });

  test('rejects a non-string database token from the provider', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          database: {
            Name: 'tna-db-123',
            Hostname: 'tna-db-123-test-org.turso.io',
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ jwt: { token: 'not-a-string' } }));
    installFetchMock(fetchMock);

    await expect(provisionCompanyDatabase('tna-db-123')).rejects.toMatchObject({
      code: 'turso_database_token_missing',
      createdDbName: 'tna-db-123',
    });
  });

  test('treats provider delete 404 as an idempotent success', async () => {
    const fetchMock = jest.fn().mockResolvedValue(mockResponse(undefined, 404));
    installFetchMock(fetchMock);

    await expect(deleteTursoDatabase('tna-db-123')).resolves.toEqual({
      dbName: 'tna-db-123',
      notFound: true,
    });
  });
});

describe('company database token rotation', () => {
  test('stores the new token, expiry, and last attempt without retry scheduler state', async () => {
    const statements: Array<{ sql: string; args?: unknown[] }> = [];
    const managementDb = createTestDbClient({
      execute: jest.fn(async (statement: { sql: string; args?: unknown[] }) => {
        statements.push(statement);
        return { rows: [], rowsAffected: 1 };
      }),
    });
    const issueToken = jest.fn(async () => ({
      token: 'token-new',
      expiresAt: 9_000,
    }));

    await expect(
      rotateCompanyDatabaseAuthToken('tna-db-123', {
        managementDb,
        issueToken,
        now: () => 3_000,
      }),
    ).resolves.toEqual({
      dbAuthToken: 'token-new',
      tokenExpiresAt: 9_000,
    });

    expect(issueToken).toHaveBeenCalledWith('tna-db-123');
    expect(statements).toHaveLength(1);
    expect(statements[0].sql).toContain('token_rotation_last_attempt_at = ?');
    expect(statements[0].sql).not.toContain('token_rotation_attempt_count');
    expect(statements[0].sql).not.toContain('token_rotation_retry_after');
    expect(statements[0].sql).not.toContain('token_rotation_last_error');
    expect(statements[0].args).toEqual([
      'sealed:token-new',
      9_000,
      3_000,
      3_000,
      'tna-db-123',
    ]);
  });

  test('rejects a rotation whose physical database mapping is no longer current', async () => {
    const managementDb = createTestDbClient({
      execute: jest.fn(async () => ({ rows: [], rowsAffected: 0 })),
    });

    await expect(
      rotateCompanyDatabaseAuthToken('tna-db-123', {
        managementDb,
        issueToken: async () => ({ token: 'token-new', expiresAt: 9_000 }),
        now: () => 3_000,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'company_database_mapping_changed',
    });
  });
});
