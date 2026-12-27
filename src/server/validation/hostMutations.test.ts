import {
  hostBreakSettingsRequestBodySchema,
  hostClosingDaySettingsRequestBodySchema,
  hostCompanySettingsRequestBodySchema,
  hostOvertimeSettingsRequestBodySchema,
  hostTimeRoundingSettingsRequestBodySchema,
  hostUserCreateRequestBodySchema,
  hostUserUpdateRequestBodySchema,
} from './hostMutations';

describe('host user mutation schemas', () => {
  it('keeps the canonical Host user creation contract', () => {
    expect(
      hostUserCreateRequestBodySchema.parse({
        displayName: '田中',
        loginName: 'tanaka',
        pin: '1234',
      }),
    ).toMatchObject({
      displayName: '田中',
      loginName: 'tanaka',
      pin: '1234',
    });
  });

  it('rejects legacy login aliases and numeric PIN coercion', () => {
    expect(
      hostUserCreateRequestBodySchema.safeParse({
        name: '田中',
        username: 'tanaka',
        pin: '1234',
      }).success,
    ).toBe(false);
    expect(
      hostUserCreateRequestBodySchema.safeParse({
        displayName: '田中',
        loginName: 'tanaka',
        pin: 1234,
      }).success,
    ).toBe(false);
  });

  it('requires the edit baseline token for user updates', () => {
    expect(
      hostUserUpdateRequestBodySchema.safeParse({ displayName: '更新後' })
        .success,
    ).toBe(false);
    expect(
      hostUserUpdateRequestBodySchema.safeParse({
        expectedUpdatedAt: '1',
        displayName: '更新後',
      }).success,
    ).toBe(false);
  });

  it('does not synthesize a PIN during a non-PIN user update', () => {
    expect(
      hostUserUpdateRequestBodySchema.parse({
        expectedUpdatedAt: 1,
        displayName: '更新後',
      }),
    ).not.toHaveProperty('pin');
  });

  it('preserves an explicitly supplied user-update PIN without coercion for domain validation', () => {
    expect(
      hostUserUpdateRequestBodySchema.parse({
        expectedUpdatedAt: 1,
        pin: '1234',
      }),
    ).toMatchObject({ expectedUpdatedAt: 1, pin: '1234' });
    expect(
      hostUserUpdateRequestBodySchema.safeParse({
        expectedUpdatedAt: 1,
        pin: 1234,
      }).success,
    ).toBe(false);
    expect(
      hostUserUpdateRequestBodySchema.parse({
        expectedUpdatedAt: 1,
        pin: '12a4',
      }),
    ).toMatchObject({ expectedUpdatedAt: 1, pin: '12a4' });
  });
});

describe('host settings mutation schemas', () => {
  it('keeps canonical company and host settings fields', () => {
    expect(
      hostCompanySettingsRequestBodySchema.parse({
        currentCompanyId: 'company-a',
        companyId: 'company-b',
        companyName: 'Company B',
        hostDisplayName: 'Host',
        hostLoginId: 'host-b',
        hostPin: '4321',
      }),
    ).toMatchObject({
      currentCompanyId: 'company-a',
      companyId: 'company-b',
      hostPin: '4321',
    });
  });

  it('does not copy old companyID or pin aliases into canonical settings fields', () => {
    expect(
      hostCompanySettingsRequestBodySchema.safeParse({
        companyID: 'company-a',
        pin: '1234',
      }).success,
    ).toBe(false);
  });

  it('uses an exact contract for every specialized Host-settings operation', () => {
    expect(
      hostBreakSettingsRequestBodySchema.parse({
        companyId: 'company-a',
        breakInputMode: 'both',
        breakPresetMinutes: '15,30',
      }),
    ).toMatchObject({ breakInputMode: 'both', breakPresetMinutes: '15,30' });
    expect(
      hostClosingDaySettingsRequestBodySchema.parse({
        companyId: 'company-a',
        closingDay: '31',
      }),
    ).toMatchObject({ closingDay: '31' });
    expect(
      hostTimeRoundingSettingsRequestBodySchema.parse({
        companyId: 'company-a',
        timeRoundingMinutes: '90',
      }),
    ).toMatchObject({ timeRoundingMinutes: '90' });
    expect(
      hostOvertimeSettingsRequestBodySchema.parse({
        companyId: 'company-a',
        overtimeStartTime: '99:99',
        effectiveFrom: 'invalid-date',
      }),
    ).toMatchObject({
      overtimeStartTime: '99:99',
      effectiveFrom: 'invalid-date',
    });
  });

  it('rejects fields owned by a different specialized Host-settings operation', () => {
    expect(
      hostBreakSettingsRequestBodySchema.safeParse({
        companyId: 'company-a',
        breakInputMode: 'both',
        closingDay: 20,
      }).success,
    ).toBe(false);
    expect(
      hostClosingDaySettingsRequestBodySchema.safeParse({
        companyId: 'company-a',
        closingDay: 20,
        timeRoundingMinutes: 5,
      }).success,
    ).toBe(false);
    expect(
      hostOvertimeSettingsRequestBodySchema.safeParse({
        companyId: 'company-a',
        overtimeStartTime: '18:00',
        breakPresetMinutes: '15,30',
      }).success,
    ).toBe(false);
  });
});
