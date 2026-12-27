import { assertValidCompanyId } from '../companyInput';
import { isValidPeriod } from '../../utils/period';
import {
  parseInternalCompanyActionBody,
  parseInternalCompanyCreateBody,
  parseInternalEmailStatusBody,
} from './internalCompanies';

describe('final Zod trust boundaries', () => {
  it('accepts the canonical internal company create body', () => {
    expect(
      parseInternalCompanyCreateBody({
        companyId: 'company-a',
        companyName: 'Company A',
        billingEmail: 'owner@example.com',
        initialHost: {
          displayName: 'Owner',
          loginName: 'owner-a',
          pin: '1234',
        },
        settings: {
          planCode: 'small',
          closingDay: 15,
          timeRoundingMinutes: 5,
        },
      }),
    ).toEqual({
      companyId: 'company-a',
      companyName: 'Company A',
      billingEmail: 'owner@example.com',
      initialHost: {
        displayName: 'Owner',
        loginName: 'owner-a',
        pin: '1234',
      },
      settings: {
        planCode: 'small',
        closingDay: 15,
        timeRoundingMinutes: 5,
      },
    });
  });

  it('rejects legacy aliases and non-string/non-boolean coercion at the internal boundary', () => {
    expect(() =>
      parseInternalCompanyCreateBody({
        companyId: 'company-a',
        name: 'Company A',
        email: 'owner@example.com',
        initialHost: {
          displayName: 'Owner',
          loginName: 'owner-a',
          pin: 1234,
        },
      }),
    ).toThrow(expect.objectContaining({ code: 'invalid_request_body' }));

    expect(() =>
      parseInternalCompanyActionBody('company.settings.update', {
        companyGenerationId: 'generation-1',
        settings: { closingDayEnabled: 1 },
      }),
    ).toThrow(expect.objectContaining({ code: 'invalid_request_body' }));
  });

  it('requires the canonical generation field for internal writes', () => {
    expect(
      parseInternalCompanyActionBody('company.suspend', {
        companyGenerationId: 'generation-1',
        reason: 'payment_failed',
      }),
    ).toEqual({
      companyGenerationId: 'generation-1',
      reason: 'payment_failed',
    });

    expect(() =>
      parseInternalCompanyActionBody('company.suspend', {
        expectedCompanyGenerationId: 'generation-1',
      }),
    ).toThrow(expect.objectContaining({ code: 'invalid_request_body' }));
  });

  it('rejects a blank canonical generation before internal mutation orchestration', () => {
    expect(() =>
      parseInternalCompanyActionBody('company.suspend', {
        companyGenerationId: '   ',
      }),
    ).toThrow(expect.objectContaining({ code: 'invalid_request_body' }));
  });

  it('accepts only the email-status request field', () => {
    expect(
      parseInternalEmailStatusBody({ email: 'owner@example.com' }),
    ).toEqual({ email: 'owner@example.com' });
    expect(() =>
      parseInternalEmailStatusBody({ email: 'owner@example.com', extra: true }),
    ).toThrow(expect.objectContaining({ code: 'invalid_request_body' }));
  });

  it('preserves companyId normalization and format errors', () => {
    expect(assertValidCompanyId('  Company-A  ')).toBe('company-a');
    expect(() => assertValidCompanyId('ab')).toThrow(
      'companyIdは64文字以内の半角英小文字・数字・ハイフンで入力してください',
    );
  });

  it('preserves YYYY-MM period semantics', () => {
    expect(isValidPeriod('2026-08')).toBe(true);
    expect(isValidPeriod('2026-01')).toBe(true);
    expect(isValidPeriod('2026-00')).toBe(false);
    expect(isValidPeriod('2026-13')).toBe(false);
    expect(isValidPeriod('26-08')).toBe(false);
  });
});
