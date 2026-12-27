/** @jest-environment node */

jest.mock('./auth', () => ({
  readVerifiedInternalRequest: jest.fn(),
}));
jest.mock('./requestLog', () => ({
  runLoggedInternalOperation: jest.fn(),
}));
jest.mock('./companyProvisioning', () => ({
  recoverInternalCompanyOperation: jest.fn(),
}));

import { createTestDbClient } from '../db/testClient';
import { readVerifiedInternalRequest } from './auth';
import { runInternalCompanyActionRoute } from './companyActionRoute';
import { runLoggedInternalOperation } from './requestLog';

const mockedReadVerifiedInternalRequest = jest.mocked(
  readVerifiedInternalRequest,
);
const mockedRunLoggedInternalOperation = jest.mocked(
  runLoggedInternalOperation,
);

const db = createTestDbClient({
  execute: async () => ({ rows: [], rowsAffected: 0 }),
});

const executeResult = {
  ok: true,
  status: 'succeeded',
  company: {
    companyId: 'company-1',
    companyGenerationId: 'generation-1',
    companyName: 'Company 1',
    appStatus: 'active',
    planCode: 'small',
    userLimit: 10,
    closingDayEnabled: false,
    closingDay: null,
    timeRoundingEnabled: false,
    timeRoundingMinutes: 1,
    overtimeEnabled: false,
    overtimeStartTime: '22:00',
  },
} as const;

describe('runInternalCompanyActionRoute input contract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedRunLoggedInternalOperation.mockResolvedValue({
      alreadyProcessed: false,
      response: executeResult,
    });
  });

  test('uses the canonical companyGenerationId field', async () => {
    mockedReadVerifiedInternalRequest.mockResolvedValue({
      requestId: 'request-1',
      method: 'PATCH',
      path: '/api/internal/companies/company-1/settings',
      rawBody:
        '{"companyGenerationId":"generation-1","settings":{"planCode":"standard"}}',
      requestHash: 'request-hash-1',
      body: {
        companyGenerationId: 'generation-1',
        settings: { planCode: 'standard' },
      },
    });

    const response = await runInternalCompanyActionRoute(
      new Request(
        'https://example.test/api/internal/companies/company-1/settings',
        { method: 'PATCH' },
      ),
      { params: { companyId: 'company-1' } },
      {
        action: 'company.settings.update',
        execute: async () => executeResult,
        getDb: () => db,
      },
    );

    expect(response.status).toBe(200);
    expect(mockedRunLoggedInternalOperation).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        requestId: 'request-1',
        action: 'company.settings.update',
        companyId: 'company-1',
        companyGenerationId: 'generation-1',
      }),
    );
  });

  test('returns the configured success status for a new operation and 200 for a replay', async () => {
    const body = {
      companyId: 'company-1',
      companyGenerationId: 'generation-1',
      companyName: 'Company 1',
      billingEmail: 'owner@example.com',
      initialHost: {
        displayName: 'Owner',
        loginName: 'owner01',
        pin: '1234',
      },
    };
    mockedReadVerifiedInternalRequest.mockResolvedValue({
      requestId: 'request-replace',
      method: 'POST',
      path: '/api/internal/companies/company-1/replace',
      rawBody: JSON.stringify(body),
      requestHash: 'request-hash-replace',
      body,
    });

    const options = {
      action: 'company.replace' as const,
      execute: async () => executeResult,
      getDb: () => db,
      successStatus: 201,
    };

    const created = await runInternalCompanyActionRoute(
      new Request(
        'https://example.test/api/internal/companies/company-1/replace',
        { method: 'POST' },
      ),
      { params: { companyId: 'company-1' } },
      options,
    );
    expect(created.status).toBe(201);

    mockedRunLoggedInternalOperation.mockResolvedValue({
      alreadyProcessed: true,
      response: executeResult,
    });
    const replayed = await runInternalCompanyActionRoute(
      new Request(
        'https://example.test/api/internal/companies/company-1/replace',
        { method: 'POST' },
      ),
      { params: { companyId: 'company-1' } },
      options,
    );
    expect(replayed.status).toBe(200);
  });

  test('rejects legacy generation aliases', async () => {
    mockedReadVerifiedInternalRequest.mockResolvedValue({
      requestId: 'request-2',
      method: 'PATCH',
      path: '/api/internal/companies/company-1/settings',
      rawBody: '{"expectedCompanyGenerationId":"generation-1"}',
      requestHash: 'request-hash-2',
      body: { expectedCompanyGenerationId: 'generation-1' },
    });

    const response = await runInternalCompanyActionRoute(
      new Request(
        'https://example.test/api/internal/companies/company-1/settings',
        { method: 'PATCH' },
      ),
      { params: { companyId: 'company-1' } },
      {
        action: 'company.settings.update',
        execute: async () => executeResult,
        getDb: () => db,
      },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'invalid_request_body',
    });
    expect(mockedRunLoggedInternalOperation).not.toHaveBeenCalled();
  });
});
