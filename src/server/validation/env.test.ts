import { getOptionalEnv, getRequiredEnv } from '../env';

const setNodeEnv = (value: string | undefined): void => {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, 'NODE_ENV');
    return;
  }
  Object.defineProperty(process.env, 'NODE_ENV', {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
};

describe('environment validation', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const touchedNames = [
    'TEST_REQUIRED_ENV',
    'TEST_OPTIONAL_ENV',
    'TEST_SECRET',
    'TEST_SETTING',
    'APP_SECRET',
    'TURSO_ADMIN_DB_AUTH_TOKEN',
    'TURSO_MANAGEMENT_DB_AUTH_TOKEN',
    'TURSO_PLATFORM_API_TOKEN',
  ];
  const originalValues = new Map(
    touchedNames.map((name) => [name, process.env[name]] as const),
  );

  afterEach(() => {
    setNodeEnv(originalNodeEnv);
    for (const name of touchedNames) {
      const value = originalValues.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  it('preserves the required-environment error contract', () => {
    delete process.env.TEST_REQUIRED_ENV;

    expect(() => getRequiredEnv('TEST_REQUIRED_ENV')).toThrow(
      'TEST_REQUIRED_ENV is not set. Create .env.local from .env.local.example and set the required value.',
    );
  });

  it('preserves optional fallback behavior', () => {
    delete process.env.TEST_OPTIONAL_ENV;
    expect(getOptionalEnv('TEST_OPTIONAL_ENV', 'fallback')).toBe('fallback');

    process.env.TEST_OPTIONAL_ENV = '';
    expect(getOptionalEnv('TEST_OPTIONAL_ENV', 'fallback')).toBe('fallback');

    process.env.TEST_OPTIONAL_ENV = 'configured';
    expect(getOptionalEnv('TEST_OPTIONAL_ENV', 'fallback')).toBe('configured');
  });

  it('preserves production placeholder and minimum-length secret checks', () => {
    setNodeEnv('production');
    process.env.TEST_SECRET = 'replace-with-secret';
    expect(() => getRequiredEnv('TEST_SECRET')).toThrow(
      'TEST_SECRET contains a known placeholder value.',
    );

    process.env.TEST_SECRET = 'short-secret';
    expect(() => getRequiredEnv('TEST_SECRET')).toThrow(
      'TEST_SECRET is too short for production use.',
    );
  });

  it.each([
    ['TURSO_ADMIN_DB_AUTH_TOKEN', 'your-admin-db-token'],
    ['TURSO_MANAGEMENT_DB_AUTH_TOKEN', 'your-management-db-token'],
  ])('rejects the project example placeholder for %s', (name, value) => {
    setNodeEnv('production');
    process.env[name] = value;

    expect(() => getRequiredEnv(name)).toThrow(
      `${name} contains a known placeholder value.`,
    );
  });

  it('rejects the optional Turso platform example placeholder', () => {
    setNodeEnv('production');
    process.env.TURSO_PLATFORM_API_TOKEN = 'your-turso-platform-api-token';

    expect(() => getOptionalEnv('TURSO_PLATFORM_API_TOKEN')).toThrow(
      'TURSO_PLATFORM_API_TOKEN contains a known placeholder value.',
    );
  });

  it('preserves the stronger APP_SECRET minimum and weak-value check', () => {
    setNodeEnv('production');
    process.env.APP_SECRET = '1234567890123456789012345678901';
    expect(() => getRequiredEnv('APP_SECRET')).toThrow(
      'APP_SECRET is too short for production use.',
    );

    process.env.APP_SECRET = 'a'.repeat(32);
    expect(() => getRequiredEnv('APP_SECRET')).toThrow(
      'APP_SECRET is obviously weak.',
    );
  });

  it('does not apply secret-strength policy to ordinary environment values', () => {
    setNodeEnv('production');
    process.env.TEST_SETTING = 'example';
    expect(getRequiredEnv('TEST_SETTING')).toBe('example');
  });

  it('keeps development secrets compatible with the existing behavior', () => {
    setNodeEnv('development');
    process.env.TEST_SECRET = 'short';
    expect(getRequiredEnv('TEST_SECRET')).toBe('short');
  });
});
