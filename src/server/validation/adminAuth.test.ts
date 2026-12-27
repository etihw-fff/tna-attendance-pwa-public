import { ApiError } from '../http';
import {
  adminLoginRequestBodySchema,
  adminPasswordChangeRequestBodySchema,
  adminSessionRevokeRequestBodySchema,
  parseAdminOperationVerificationBody,
} from './adminAuth';

const expectApiError = (run: () => unknown, code: string): void => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code });
    return;
  }
  throw new Error(`Expected ApiError: ${code}`);
};

describe('adminLoginRequestBodySchema', () => {
  it('accepts the current admin login contract', () => {
    expect(
      adminLoginRequestBodySchema.parse({
        password: 'sample-value',
        mfaCode: '123456',
        recoveryCode: '',
      }),
    ).toEqual({
      password: 'sample-value',
      mfaCode: '123456',
      recoveryCode: '',
    });
  });

  it('rejects non-string credentials instead of coercing them', () => {
    expect(
      adminLoginRequestBodySchema.safeParse({
        password: 1234,
        mfaCode: '',
        recoveryCode: '',
      }).success,
    ).toBe(false);
  });

  it('rejects an empty password before authentication or database access', () => {
    expect(
      adminLoginRequestBodySchema.safeParse({
        password: '',
        mfaCode: '',
        recoveryCode: '',
      }).success,
    ).toBe(false);
  });

  it('rejects an array instead of treating it as a request object', () => {
    expect(
      adminLoginRequestBodySchema.safeParse(['sample-value']).success,
    ).toBe(false);
  });
});

describe('parseAdminOperationVerificationBody', () => {
  it('accepts the current admin sensitive-action contract', () => {
    expect(
      parseAdminOperationVerificationBody({
        adminPassword: 'sample-value',
        mfaCode: '123456',
      }),
    ).toEqual({ adminPassword: 'sample-value', mfaCode: '123456' });
  });

  it('does not accept the old currentPassword alias', () => {
    expectApiError(
      () =>
        parseAdminOperationVerificationBody({
          currentPassword: 'sample-value',
          mfaCode: '123456',
        }),
      'admin_operation_password_required',
    );
  });

  it('rejects malformed TOTP instead of stripping non-digits', () => {
    expectApiError(
      () =>
        parseAdminOperationVerificationBody({
          adminPassword: 'sample-value',
          mfaCode: '12a34-56',
        }),
      'admin_operation_mfa_required',
    );
  });

  it('rejects an array instead of treating it as a request object', () => {
    expect(() =>
      parseAdminOperationVerificationBody(['sample-value', '123456']),
    ).toThrow(ApiError);
  });
});

describe('adminPasswordChangeRequestBodySchema', () => {
  it('accepts the current password-change request contract', () => {
    expect(
      adminPasswordChangeRequestBodySchema.parse({
        adminPassword: 'current-password',
        newPassword: 'new-password',
        mfaCode: '123456',
      }),
    ).toEqual({
      adminPassword: 'current-password',
      newPassword: 'new-password',
      mfaCode: '123456',
    });
  });

  it('rejects non-string password-change fields instead of coercing them', () => {
    expect(
      adminPasswordChangeRequestBodySchema.safeParse({
        adminPassword: false,
        newPassword: 123,
        mfaCode: '123456',
      }).success,
    ).toBe(false);
  });
});

describe('adminSessionRevokeRequestBodySchema', () => {
  it('owns the non-empty session id contract', () => {
    expect(
      adminSessionRevokeRequestBodySchema.safeParse({ sessionId: '' }).success,
    ).toBe(false);
    expect(
      adminSessionRevokeRequestBodySchema.safeParse({ sessionId: 'session-1' })
        .success,
    ).toBe(true);
  });
});
