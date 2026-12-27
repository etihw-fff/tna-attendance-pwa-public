import { loginRequestBodySchema, pinRequestBodySchema } from './auth';

const hasIssueAt = (
  result: ReturnType<typeof loginRequestBodySchema.safeParse>,
  path: string,
): boolean =>
  !result.success &&
  result.error.issues.some((issue) => issue.path[0] === path);

describe('loginRequestBodySchema', () => {
  it('normalizes the canonical login name and preserves a string PIN', () => {
    const result = loginRequestBodySchema.safeParse({
      loginName: ' Ｕｓｅｒ１ ',
      pin: '1234',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ loginName: 'User1', pin: '1234' });
    }
  });

  it('rejects legacy login-name aliases and unknown fields', () => {
    expect(
      loginRequestBodySchema.safeParse({
        username: 'fallback-user',
        pin: '1234',
      }).success,
    ).toBe(false);
    expect(
      loginRequestBodySchema.safeParse({
        loginName: 'user1',
        pin: '1234',
        ignored: true,
      }).success,
    ).toBe(false);
  });

  it('reports a malformed PIN at the pin boundary', () => {
    const result = loginRequestBodySchema.safeParse({
      loginName: 'user1',
      pin: '123',
    });

    expect(result.success).toBe(false);
    expect(hasIssueAt(result, 'pin')).toBe(true);
  });

  it('rejects a numeric PIN instead of coercing it', () => {
    const result = loginRequestBodySchema.safeParse({
      loginName: 'user1',
      pin: 1234,
    });

    expect(result.success).toBe(false);
    expect(hasIssueAt(result, 'pin')).toBe(true);
  });

  it('rejects an array instead of treating it as a request object', () => {
    expect(loginRequestBodySchema.safeParse(['user1', '1234']).success).toBe(
      false,
    );
  });
});

describe('pinRequestBodySchema', () => {
  it('accepts a canonical string PIN', () => {
    expect(pinRequestBodySchema.parse({ pin: '1234' })).toEqual({
      pin: '1234',
    });
  });

  it('rejects a numeric PIN instead of coercing it', () => {
    expect(pinRequestBodySchema.safeParse({ pin: 1234 }).success).toBe(false);
  });

  it('rejects missing or unknown fields', () => {
    expect(pinRequestBodySchema.safeParse({}).success).toBe(false);
    expect(
      pinRequestBodySchema.safeParse({ pin: '1234', ignored: true }).success,
    ).toBe(false);
  });

  it('rejects an array instead of treating it as a request object', () => {
    expect(pinRequestBodySchema.safeParse(['1234']).success).toBe(false);
  });
});
