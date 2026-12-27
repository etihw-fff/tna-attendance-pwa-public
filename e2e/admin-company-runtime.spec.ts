import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';
import { installStandaloneMode } from './helpers/pwa';
import { toUnknownRecord } from '../src/utils/unknownRecord';
import { installAdminSecurityRoutes } from './helpers/routes';

const generationId = 'company_generation_1';
const companyUpdatedAt = 1;
const testAdminPassword = 'test-admin-password';
const wrongAdminPassword = 'wrong-password';
const primaryMfaCode = '123456';
const secondaryMfaCode = '654321';
const testHostPin = '1234';
const invalidHostPin = '123';

const companyDetail = (status = 'active') => ({
  id: 'company-1',
  name: 'Test Company',
  status,
  activeUserCount: 0,
  userLimit: 5,
  planCode: 'small',
  closingDayEnabled: true,
  timeRoundingEnabled: false,
  overtimeFeatureEnabled: true,
  provisionedBy: 'admin',
  createdAt: Date.now(),
  generationId,
  updatedAt: companyUpdatedAt,
  suspendedReason: status === 'inactive' ? 'maintenance' : null,
  suspendedAt: status === 'inactive' ? Date.now() : null,
  hosts: [
    {
      id: 'host-1',
      displayName: 'Host One',
      loginName: 'host01',
      isActive: true,
    },
  ],
  internalApiLogs: [],
});

const fulfillCompanyDetail = async (route: Route, status = 'active') => {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, company: companyDetail(status) }),
  });
};

const expectCompanyDetailReady = async (page: Page) => {
  await expect(page.getByLabel('会社名')).toHaveValue('Test Company');
};

const fillAdminSensitiveVerification = async (
  page: Page,
  password: string,
  mfaCode: string,
) => {
  const panel = page.locator('[data-tna-sensitive-panel="admin"]');
  await expect(panel).toBeVisible();
  const passwordInput = panel.getByLabel('Adminパスワード', { exact: true });
  const mfaInput = panel.getByLabel('Authenticator 6桁コード');
  await passwordInput.fill(password);
  await expect(passwordInput).toHaveValue(password);
  await mfaInput.fill(mfaCode);
  await expect(mfaInput).toHaveValue(mfaCode);
  await mfaInput.blur();
};

test('Admin company creation uses the sensitive verification UI and sends the full payload', async ({
  page,
}) => {
  await installStandaloneMode(page);
  let createBody: unknown = null;
  let createRequests = 0;

  await page.route('**/api/admin/companies', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, companies: [] }),
      });
      return;
    }
    createRequests += 1;
    createBody = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, company: { id: 'company-new' } }),
    });
  });
  await page.route('**/api/admin/companies/company-new', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        company: { ...companyDetail(), id: 'company-new', name: 'New Company' },
      }),
    });
  });

  await page.goto('/admin/companies/new');
  await page.getByLabel('会社ID').fill('company-new');
  await page.getByLabel('会社名').fill('New Company');
  await page.getByLabel('host user名').fill('host-new');
  await page.getByLabel('host表示名').fill('Host New');
  await page.getByLabel('host PIN', { exact: true }).fill(testHostPin);
  await page.getByRole('button', { name: '会社を作成' }).click();

  await expect(page.getByText('会社と初期Hostを作成')).toBeVisible();
  await fillAdminSensitiveVerification(page, testAdminPassword, primaryMfaCode);
  const confirmButton = page.getByRole('button', {
    name: '本人確認して会社を作成',
  });
  await expect(confirmButton).toBeEnabled();
  await confirmButton.click();
  await expect.poll(() => createRequests, { timeout: 15_000 }).toBe(1);
  await expect(page).toHaveURL(/\/admin\/companies\/company-new$/, {
    timeout: 15_000,
  });
  expect(createBody).toEqual({
    companyId: 'company-new',
    name: 'New Company',
    planCode: 'small',
    closingDayEnabled: true,
    timeRoundingEnabled: false,
    overtimeEnabled: false,
    hosts: [
      {
        displayName: 'Host New',
        loginName: 'host-new',
        pin: testHostPin,
      },
    ],
    adminPassword: testAdminPassword,
    mfaCode: primaryMfaCode,
  });
});

test('Admin company detail saves normal edits and performs suspend/reactivate actions', async ({
  page,
}) => {
  await installStandaloneMode(page);
  let status = 'active';
  const requests: Array<{ method: string; body: unknown }> = [];

  await page.route('**/api/admin/companies/company-1', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await fulfillCompanyDetail(route, status);
      return;
    }
    if (method === 'PATCH') {
      const body = toUnknownRecord(route.request().postDataJSON());
      requests.push({ method, body });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          company: { ...companyDetail(status), name: String(body.name) },
        }),
      });
      return;
    }
    if (method !== 'POST') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'unexpected request method' }),
      });
      return;
    }
    const body = toUnknownRecord(route.request().postDataJSON());
    requests.push({ method, body });
    status = body.action === 'suspend' ? 'inactive' : 'active';
    await fulfillCompanyDetail(route, status);
  });

  await page.goto('/admin/companies/company-1');
  await expectCompanyDetailReady(page);

  await page.getByLabel('会社名').fill('Edited Company');
  await expect(page.getByLabel('会社名')).toHaveValue('Edited Company');
  const saveButton = page.getByRole('button', { name: '保存', exact: true });
  await saveButton.click();
  await expect.poll(() => requests.length).toBe(1);
  await expect(saveButton).toBeEnabled();

  await page.getByPlaceholder('manual_suspend').fill('maintenance');
  await page.getByRole('button', { name: '会社を停止' }).click();
  await fillAdminSensitiveVerification(page, testAdminPassword, primaryMfaCode);
  await page.getByRole('button', { name: '本人確認して会社を停止' }).click();
  await expect.poll(() => requests.length, { timeout: 15_000 }).toBe(2);
  await expect(page.getByRole('button', { name: '会社を再開' })).toBeVisible();
  await expect(
    page.locator('p.tna-text-warning').filter({ hasText: 'inactive' }),
  ).toBeVisible();
  await expect(page.locator('[data-tna-sensitive-panel]')).toHaveCount(0);

  await page.getByRole('button', { name: '会社を再開' }).click();
  await fillAdminSensitiveVerification(
    page,
    testAdminPassword,
    secondaryMfaCode,
  );
  await page.getByRole('button', { name: '本人確認して会社を再開' }).click();
  await expect.poll(() => requests.length, { timeout: 15_000 }).toBe(3);
  await expect(page.getByRole('button', { name: '会社を停止' })).toBeVisible();

  expect(requests).toEqual([
    {
      method: 'PATCH',
      body: {
        expectedCompanyGenerationId: generationId,
        expectedCompanyUpdatedAt: companyUpdatedAt,
        name: 'Edited Company',
        planCode: 'small',
        closingDayEnabled: true,
        timeRoundingEnabled: false,
        overtimeEnabled: true,
        hosts: [
          {
            id: 'host-1',
            displayName: 'Host One',
            loginName: 'host01',
            pin: '',
            deactivate: false,
          },
        ],
      },
    },
    {
      method: 'POST',
      body: {
        action: 'suspend',
        reason: 'maintenance',
        expectedCompanyGenerationId: generationId,
        adminPassword: testAdminPassword,
        mfaCode: primaryMfaCode,
      },
    },
    {
      method: 'POST',
      body: {
        action: 'reactivate',
        reason: '',
        expectedCompanyGenerationId: generationId,
        adminPassword: testAdminPassword,
        mfaCode: secondaryMfaCode,
      },
    },
  ]);
});

test('Admin company detail rejects invalid edit drafts before save or verification', async ({
  page,
}) => {
  await installStandaloneMode(page);
  let patchCount = 0;

  await page.route('**/api/admin/companies/company-1', async (route) => {
    if (route.request().method() === 'GET') {
      await fulfillCompanyDetail(route);
      return;
    }
    if (route.request().method() === 'PATCH') patchCount += 1;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: 'unexpected request' }),
    });
  });

  await page.goto('/admin/companies/company-1');
  await expectCompanyDetailReady(page);
  await page.getByLabel('会社名').fill('   ');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    page.getByText('会社名を入力してください', { exact: true }),
  ).toBeVisible();
  expect(patchCount).toBe(0);

  await page.getByLabel('会社名').fill('Test Company');
  await page
    .getByLabel('host PIN変更（空欄なら変更しない）')
    .fill(invalidHostPin);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    page.getByText('hostの表示名・user名・PINを確認してください', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '本人確認して保存' }),
  ).toHaveCount(0);
  expect(patchCount).toBe(0);
});

test('Admin company detail freezes and submits the validated sensitive edit draft', async ({
  page,
}) => {
  await installStandaloneMode(page);
  let patchBody: unknown = null;

  await page.route('**/api/admin/companies/company-1', async (route) => {
    if (route.request().method() === 'GET') {
      await fulfillCompanyDetail(route);
      return;
    }
    if (route.request().method() === 'PATCH') {
      patchBody = route.request().postDataJSON();
      const body = toUnknownRecord(patchBody);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          company: { ...companyDetail(), name: String(body.name) },
        }),
      });
      return;
    }
    await fulfillCompanyDetail(route);
  });

  await page.goto('/admin/companies/company-1');
  await expectCompanyDetailReady(page);
  await page.getByLabel('会社名').fill(' Edited Company ');
  await page.getByLabel('host PIN変更（空欄なら変更しない）').fill(testHostPin);
  await page.getByRole('button', { name: '保存', exact: true }).click();

  await expect(page.getByLabel('会社名')).toBeDisabled();
  await expect(
    page.getByLabel('host PIN変更（空欄なら変更しない）'),
  ).toBeDisabled();
  await expect(page.getByPlaceholder('manual_suspend')).toBeDisabled();

  await fillAdminSensitiveVerification(page, testAdminPassword, primaryMfaCode);
  await page.getByRole('button', { name: '本人確認して保存' }).click();

  await expect.poll(() => patchBody).not.toBeNull();
  expect(patchBody).toEqual({
    expectedCompanyGenerationId: generationId,
    expectedCompanyUpdatedAt: companyUpdatedAt,
    name: 'Edited Company',
    planCode: 'small',
    closingDayEnabled: true,
    timeRoundingEnabled: false,
    overtimeEnabled: true,
    hosts: [
      {
        id: 'host-1',
        displayName: 'Host One',
        loginName: 'host01',
        pin: testHostPin,
        deactivate: false,
      },
    ],
    adminPassword: testAdminPassword,
    mfaCode: primaryMfaCode,
  });
});

test('Admin company status verification failure stays on the company page', async ({
  page,
}) => {
  await installStandaloneMode(page);

  await page.route('**/api/admin/companies/company-1', async (route) => {
    if (route.request().method() === 'GET') {
      await fulfillCompanyDetail(route);
      return;
    }
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        error: 'AdminパスワードまたはAuthenticatorコードが違います',
        code: 'admin_operation_verification_failed',
      }),
    });
  });

  await page.goto('/admin/companies/company-1');
  await expectCompanyDetailReady(page);
  await page.getByPlaceholder('manual_suspend').fill('maintenance');
  await page.getByRole('button', { name: '会社を停止' }).click();
  await expect(page.getByPlaceholder('manual_suspend')).toBeDisabled();

  await fillAdminSensitiveVerification(
    page,
    wrongAdminPassword,
    primaryMfaCode,
  );
  await page.getByRole('button', { name: '本人確認して会社を停止' }).click();

  await expect(page).toHaveURL(/\/admin\/companies\/company-1$/);
  await expect(
    page.getByText('AdminパスワードまたはAuthenticatorコードが違います', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '本人確認して会社を停止' }),
  ).toBeEnabled();
});

test('Admin full company delete requires company ID plus password and MFA verification', async ({
  page,
}) => {
  await installStandaloneMode(page);
  let deleteBody: unknown = null;

  await page.route('**/api/admin/companies/company-1', async (route) => {
    if (route.request().method() === 'GET') {
      await fulfillCompanyDetail(route);
      return;
    }
    if (route.request().method() === 'DELETE') {
      deleteBody = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          deleted: true,
          companyId: 'company-1',
          deletedCompanyDatabase: null,
        }),
      });
      return;
    }
    await fulfillCompanyDetail(route);
  });
  await page.route('**/api/admin/companies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, companies: [] }),
    });
  });
  await installAdminSecurityRoutes(page);

  await page.goto('/admin/companies/company-1');
  await expectCompanyDetailReady(page);
  await page.getByLabel('確認のため会社IDを入力').fill('company-1');
  await page.getByRole('button', { name: '会社を完全削除' }).click();
  await expect(page.getByLabel('確認のため会社IDを入力')).toBeDisabled();
  await fillAdminSensitiveVerification(
    page,
    testAdminPassword,
    secondaryMfaCode,
  );
  await page.getByRole('button', { name: '本人確認して完全削除' }).click();

  await expect(page).toHaveURL(/\/admin$/);
  expect(deleteBody).toEqual({
    confirmCompanyId: 'company-1',
    expectedCompanyGenerationId: generationId,
    adminPassword: testAdminPassword,
    mfaCode: secondaryMfaCode,
  });
});
