jest.mock('../admin/companies', () => ({
  createCompanyFromInternal: jest.fn(),
  findCompanyByBillingEmail: jest.fn(),
  reactivateCompany: jest.fn(),
  readCompanyAdminDetail: jest.fn(),
  replaceCompanyFromInternal: jest.fn(),
  suspendCompany: jest.fn(),
  updateCompanySettings: jest.fn(),
  validateCompanyCreateFromInternal: jest.fn(),
  validateCompanyReplacementFromInternal: jest.fn(),
}));

import { readCompanyAdminDetail } from '../admin/companies';
import type { CompanyAdminDetailWithGeneration } from '../admin/companyReadModels';
import { createTestDbClient } from '../db/testClient';
import { ApiError } from '../http';
import { recoverInternalCompanyOperation } from './companyProvisioning';
import { parseInternalCompanyActionBody } from '../validation/internalCompanies';

const mockedReadCompanyAdminDetail = jest.mocked(readCompanyAdminDetail);

const db = createTestDbClient({
  execute: async () => ({ rows: [], rowsAffected: 0 }),
});

const activeCompany = {
  id: 'company-1',
  generationId: 'generation-1',
  name: 'Company 1',
  billingEmail: 'owner@example.com',
  status: 'active',
  suspendedReason: null,
  suspendedAt: null,
  provisionedBy: 'internal_api',
  planCode: 'small',
  planLabel: 'user数10人以下',
  userLimit: 10,
  closingDayEnabled: true,
  closingDay: 25,
  timeRoundingEnabled: false,
  timeRoundingMinutes: 1,
  overtimeFeatureEnabled: false,
  overtimeEnabled: false,
  overtimeStartTime: '22:00',
  createdAt: 1,
  updatedAt: 1,
  activeUserCount: 0,
  hosts: [
    {
      id: 'host-1',
      companyId: 'company-1',
      displayName: 'Owner',
      loginName: 'owner01',
      isActive: true,
      createdAt: 1,
      updatedAt: 1,
    },
  ],
  database: {
    companyId: 'company-1',
    dbName: 'company-1-db',
    dbUrl: 'file:company-1.db',
    tokenStored: false,
    tokenExpiresAt: null,
    createdAt: 1,
    updatedAt: 1,
  },
  internalApiLogs: [],
  overtimePolicies: [],
  overtimeReconciliationJobs: [],
} satisfies CompanyAdminDetailWithGeneration;

const companyWith = (
  overrides: Partial<CompanyAdminDetailWithGeneration>,
): CompanyAdminDetailWithGeneration => ({
  ...activeCompany,
  ...overrides,
});

const notFound = () => new ApiError(404, 'not found', 'company_not_found');

describe('internal company settings ownership', () => {
  it('rejects Host-owned overtimeStartTime on existing-company settings updates', () => {
    expect(() =>
      parseInternalCompanyActionBody('company.settings.update', {
        companyGenerationId: 'generation-1',
        settings: { overtimeStartTime: '21:00' },
      }),
    ).toThrow();

    expect(
      parseInternalCompanyActionBody('company.settings.update', {
        companyGenerationId: 'generation-1',
        settings: { overtimeEnabled: false },
      }),
    ).toEqual({
      companyGenerationId: 'generation-1',
      settings: { overtimeEnabled: false },
    });
  });
});

describe('recoverInternalCompanyOperation recovery safety', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['empty body', {}],
    ['generation metadata only', { companyGenerationId: 'generation-1' }],
    ['empty nested settings', { settings: {} }],
  ])('fails closed for an unverifiable settings %s', async (_label, body) => {
    const result = await recoverInternalCompanyOperation(db, {
      action: 'company.settings.update',
      companyId: 'company-1',
      companyGenerationId: 'generation-1',
      body,
    });

    expect(result).toEqual({ status: 'unknown' });
    expect(mockedReadCompanyAdminDetail).not.toHaveBeenCalled();
  });

  it('distinguishes safe create recovery from retry and unknown states', async () => {
    mockedReadCompanyAdminDetail.mockResolvedValueOnce(activeCompany);
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.create',
        companyId: 'company-1',
        companyGenerationId: 'generation-1',
        body: { companyId: 'company-1' },
      }),
    ).resolves.toMatchObject({
      status: 'succeeded',
      response: { company: { companyGenerationId: 'generation-1' } },
    });

    mockedReadCompanyAdminDetail.mockRejectedValueOnce(notFound());
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.create',
        companyId: 'company-1',
        companyGenerationId: 'generation-1',
        body: { companyId: 'company-1' },
      }),
    ).resolves.toEqual({ status: 'retry' });

    mockedReadCompanyAdminDetail.mockResolvedValueOnce(
      companyWith({ hosts: [] }),
    );
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.create',
        companyId: 'company-1',
        companyGenerationId: 'generation-1',
        body: { companyId: 'company-1' },
      }),
    ).resolves.toEqual({ status: 'unknown' });
  });

  it('recovers suspend and reactivate only from their applied status', async () => {
    mockedReadCompanyAdminDetail.mockResolvedValueOnce(
      companyWith({ status: 'inactive' }),
    );
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.suspend',
        companyId: 'company-1',
        companyGenerationId: 'generation-1',
        body: {},
      }),
    ).resolves.toMatchObject({ status: 'succeeded' });

    mockedReadCompanyAdminDetail.mockResolvedValueOnce(activeCompany);
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.suspend',
        companyId: 'company-1',
        companyGenerationId: 'generation-1',
        body: {},
      }),
    ).resolves.toEqual({ status: 'retry' });

    mockedReadCompanyAdminDetail.mockResolvedValueOnce(activeCompany);
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.reactivate',
        companyId: 'company-1',
        companyGenerationId: 'generation-1',
        body: {},
      }),
    ).resolves.toMatchObject({ status: 'succeeded' });

    mockedReadCompanyAdminDetail.mockResolvedValueOnce(
      companyWith({ status: 'inactive' }),
    );
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.reactivate',
        companyId: 'company-1',
        companyGenerationId: 'generation-1',
        body: {},
      }),
    ).resolves.toEqual({ status: 'retry' });
  });

  it('recovers replacement success and retry states without guessing ambiguous outcomes', async () => {
    mockedReadCompanyAdminDetail.mockResolvedValueOnce(
      companyWith({ id: 'replacement-company' }),
    );
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.replace',
        companyId: 'old-company',
        companyGenerationId: 'generation-1',
        body: { companyId: 'replacement-company' },
      }),
    ).resolves.toMatchObject({ status: 'succeeded' });

    mockedReadCompanyAdminDetail
      .mockRejectedValueOnce(notFound())
      .mockResolvedValueOnce(
        companyWith({ id: 'old-company', status: 'inactive' }),
      );
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.replace',
        companyId: 'old-company',
        companyGenerationId: 'generation-1',
        body: { companyId: 'replacement-company' },
      }),
    ).resolves.toEqual({ status: 'retry' });

    mockedReadCompanyAdminDetail.mockResolvedValueOnce(
      companyWith({ id: 'replacement-company', hosts: [] }),
    );
    mockedReadCompanyAdminDetail.mockResolvedValueOnce(
      companyWith({ id: 'old-company', status: 'active' }),
    );
    await expect(
      recoverInternalCompanyOperation(db, {
        action: 'company.replace',
        companyId: 'old-company',
        companyGenerationId: 'generation-1',
        body: { companyId: 'replacement-company' },
      }),
    ).resolves.toEqual({ status: 'unknown' });
  });
});
