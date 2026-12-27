import {
  adminCompanyCreateRequestBodySchema,
  adminCompanyDeleteRequestBodySchema,
  adminCompanyStatusRequestBodySchema,
  adminCompanyUpdateRequestBodySchema,
} from './adminCompanies';

const generationId = 'company_generation_a';

const createBody = {
  companyId: 'company-a',
  name: 'Company A',
  planCode: 'small',
  closingDayEnabled: true,
  timeRoundingEnabled: false,
  overtimeEnabled: false,
  hosts: [
    {
      displayName: 'Owner',
      loginName: 'owner-a',
      pin: '1234',
    },
  ],
  adminPassword: 'password',
  mfaCode: '123456',
};

const updateBody = {
  expectedCompanyGenerationId: generationId,
  expectedCompanyUpdatedAt: 1,
  name: 'Company A',
  planCode: 'small',
  closingDayEnabled: true,
  timeRoundingEnabled: false,
  overtimeEnabled: false,
  hosts: [
    {
      id: 'host-a',
      displayName: 'Owner',
      loginName: 'owner-a',
      pin: '',
      deactivate: false,
    },
  ],
};

describe('Admin company request-body schemas', () => {
  it('preserves the current canonical request shapes', () => {
    expect(adminCompanyCreateRequestBodySchema.parse(createBody)).toEqual(
      createBody,
    );
    expect(adminCompanyUpdateRequestBodySchema.parse(updateBody)).toEqual(
      updateBody,
    );
    expect(
      adminCompanyStatusRequestBodySchema.parse({
        action: 'suspend',
        reason: '',
        expectedCompanyGenerationId: generationId,
        adminPassword: 'password',
        mfaCode: '123456',
      }),
    ).toEqual({
      action: 'suspend',
      reason: '',
      expectedCompanyGenerationId: generationId,
      adminPassword: 'password',
      mfaCode: '123456',
    });
    expect(
      adminCompanyDeleteRequestBodySchema.parse({
        confirmCompanyId: 'company-a',
        expectedCompanyGenerationId: generationId,
        adminPassword: 'password',
        mfaCode: '123456',
      }),
    ).toEqual({
      confirmCompanyId: 'company-a',
      expectedCompanyGenerationId: generationId,
      adminPassword: 'password',
      mfaCode: '123456',
    });
  });

  it('rejects non-object request bodies and wrong canonical types', () => {
    expect(adminCompanyCreateRequestBodySchema.safeParse(null).success).toBe(
      false,
    );
    expect(adminCompanyUpdateRequestBodySchema.safeParse([]).success).toBe(
      false,
    );
    expect(
      adminCompanyCreateRequestBodySchema.safeParse({
        ...createBody,
        hosts: [{ ...createBody.hosts[0], pin: 1234 }],
      }).success,
    ).toBe(false);
    expect(
      adminCompanyUpdateRequestBodySchema.safeParse({
        ...updateBody,
        closingDayEnabled: 'true',
      }).success,
    ).toBe(false);
    expect(
      adminCompanyUpdateRequestBodySchema.safeParse({
        ...updateBody,
        expectedCompanyUpdatedAt: '1',
      }).success,
    ).toBe(false);
    expect(
      adminCompanyStatusRequestBodySchema.safeParse({
        action: 'suspend',
        reason: 123,
        expectedCompanyGenerationId: generationId,
        adminPassword: 'password',
        mfaCode: '123456',
      }).success,
    ).toBe(false);
    expect(
      adminCompanyDeleteRequestBodySchema.safeParse({
        confirmCompanyId: 123,
        expectedCompanyGenerationId: generationId,
        adminPassword: 'password',
        mfaCode: '123456',
      }).success,
    ).toBe(false);
  });

  it('rejects removed compatibility and unused Admin-only fields', () => {
    expect(
      adminCompanyCreateRequestBodySchema.safeParse({
        ...createBody,
        databaseMode: 'auto',
      }).success,
    ).toBe(false);
    expect(
      adminCompanyStatusRequestBodySchema.safeParse({
        action: 'reactivate',
        reason: '',
        expectedCompanyGenerationId: generationId,
        adminPassword: 'password',
        mfaCode: '123456',
        hostPin: '1234',
      }).success,
    ).toBe(false);
    expect(
      adminCompanyUpdateRequestBodySchema.safeParse({
        ...updateBody,
        hosts: [{ ...updateBody.hosts[0], hostPin: '1234' }],
      }).success,
    ).toBe(false);
    expect(
      adminCompanyDeleteRequestBodySchema.safeParse({
        confirmCompanyId: 'company-a',
        deleteCompanyDatabase: true,
        expectedCompanyGenerationId: generationId,
        adminPassword: 'password',
        mfaCode: '123456',
      }).success,
    ).toBe(false);
  });

  it('owns generation-ID normalization and validation at the request boundary', () => {
    expect(
      adminCompanyUpdateRequestBodySchema.parse({
        ...updateBody,
        expectedCompanyGenerationId: `  ${generationId}  `,
      }).expectedCompanyGenerationId,
    ).toBe(generationId);

    expect(() =>
      adminCompanyUpdateRequestBodySchema.parse({
        ...updateBody,
        expectedCompanyGenerationId: '',
      }),
    ).toThrow('会社状態が変更されています');

    expect(() =>
      adminCompanyUpdateRequestBodySchema.parse({
        ...updateBody,
        expectedCompanyGenerationId: 'generation-a',
      }),
    ).toThrow('会社状態が不正です');
  });

  it('leaves unrelated business-value validation in the existing service layer', () => {
    expect(
      adminCompanyUpdateRequestBodySchema.safeParse({
        ...updateBody,
        planCode: 'not-a-real-plan',
        hosts: [{ ...updateBody.hosts[0], pin: 'not-a-pin' }],
      }).success,
    ).toBe(true);
  });

  it('rejects unsupported company status operations at the request boundary', () => {
    expect(
      adminCompanyStatusRequestBodySchema.safeParse({
        action: 'not-a-real-action',
        reason: '',
        expectedCompanyGenerationId: generationId,
        adminPassword: 'password',
        mfaCode: '123456',
      }).success,
    ).toBe(false);
  });
});
