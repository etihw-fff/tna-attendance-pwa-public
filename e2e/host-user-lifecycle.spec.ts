import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createAuthSessionResponse,
  createHostSession,
} from './helpers/authSession';
import { installStandaloneMode } from './helpers/pwa';
import {
  createHostDashboardResponse,
  type HostDashboardFixtureUser,
  readHostDashboardRequest,
} from './helpers/hostDashboard';
import {
  completeHostVerification,
  installLoggedOutLoginRoutes,
  installSuccessfulHostReauthRoute,
} from './helpers/routes';

const hostSession = createHostSession();

const loginWithManagedUser = async (page: Page) => {
  let currentUser: HostDashboardFixtureUser | null = {
    id: 'user-1',
    companyId: 'company-1',
    displayName: '山田 太郎',
    loginName: 'yamada01',
    isActive: true,
    createdAt: 1,
    updatedAt: 1,
  };
  let dashboardAvailable = true;

  await installStandaloneMode(page);
  await installLoggedOutLoginRoutes(
    page,
    createAuthSessionResponse(hostSession),
  );
  await installSuccessfulHostReauthRoute(page);
  await page.route('**/api/host/dashboard?**', async (route) => {
    if (!dashboardAvailable) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          code: 'dashboard_failed',
          message: 'dashboard refresh failed',
        }),
      });
      return;
    }
    const { period } = readHostDashboardRequest(route.request().url());
    const users = currentUser ? [currentUser] : [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(createHostDashboardResponse({ period, users })),
    });
  });

  await page.goto('/');
  await page.getByPlaceholder('例：tanaka01').fill('host01');
  await page.getByPlaceholder('0000').fill('1234');
  await page.getByRole('button', { name: 'ログイン' }).click();
  await page.getByRole('button', { name: 'ユーザー管理' }).click();
  await expect(
    page.getByRole('button', { name: '山田 太郎を編集' }),
  ).toBeVisible();

  return {
    setCurrentUser(value: HostDashboardFixtureUser | null) {
      currentUser = value;
    },
    setDashboardAvailable(value: boolean) {
      dashboardAvailable = value;
    },
  };
};

test('Host creates a User after verification', async ({ page }) => {
  const state = await loginWithManagedUser(page);
  let submitted: unknown = null;
  const created: HostDashboardFixtureUser = {
    id: 'user-2',
    companyId: 'company-1',
    displayName: '佐藤 花子',
    loginName: 'sato01',
    isActive: true,
    createdAt: 2,
    updatedAt: 2,
  };

  await page.route('**/api/host/users', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    submitted = route.request().postDataJSON();
    state.setDashboardAvailable(false);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, user: created }),
    });
  });

  await page.getByRole('button', { name: 'ユーザーを追加' }).click();
  const sheet = page.getByRole('dialog', { name: 'ユーザーを追加' });
  await sheet.getByPlaceholder('例：山田 太郎').fill('佐藤 花子');
  await sheet.getByPlaceholder('例：yamada01').fill('sato01');
  await sheet.getByLabel('PIN', { exact: true }).fill('5678');
  await sheet.getByRole('button', { name: 'userを追加' }).click();
  await expect(
    sheet.getByRole('button', { name: '本人確認してuserを追加' }),
  ).toBeVisible();
  expect(submitted).toBeNull();
  await completeHostVerification(page, '本人確認してuserを追加');
  await expect.poll(() => submitted).not.toBeNull();
  expect(submitted).toEqual({
    companyId: 'company-1',
    displayName: '佐藤 花子',
    loginName: 'sato01',
    pin: '5678',
  });
  await expect(
    page.getByRole('button', { name: '佐藤 花子を編集' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '山田 太郎を編集' }),
  ).toBeVisible();
});

test('Host edits a managed user including PIN through inline verification', async ({
  page,
}) => {
  const state = await loginWithManagedUser(page);
  let patchBody: unknown = null;

  await page.route('**/api/host/users/user-1', async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.fallback();
      return;
    }
    patchBody = route.request().postDataJSON();
    const updated: HostDashboardFixtureUser = {
      id: 'user-1',
      companyId: 'company-1',
      displayName: '山田 次郎',
      loginName: 'yamada02',
      isActive: true,
      createdAt: 1,
      updatedAt: 2,
    };
    state.setCurrentUser(updated);
    state.setDashboardAvailable(false);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, user: updated }),
    });
  });

  await page.getByRole('button', { name: '山田 太郎を編集' }).click();
  const panel = page.locator('[data-tna-host-user-edit-panel="true"]');
  await panel.getByLabel('表示名').fill('山田 次郎');
  await panel.getByLabel('user名').fill('yamada02');
  await panel.getByLabel('PIN', { exact: true }).pressSequentially('56a78');
  await panel.getByRole('button', { name: '保存' }).click();

  await completeHostVerification(page, '本人確認して保存');

  await expect.poll(() => patchBody).not.toBeNull();
  expect(patchBody).toEqual({
    expectedUpdatedAt: 1,
    displayName: '山田 次郎',
    loginName: 'yamada02',
    pin: '5678',
  });
  await expect(
    page.getByRole('button', { name: '山田 次郎を編集' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '月次管理' }).click();
  const monthlySummary = page.locator('section').filter({
    has: page.getByRole('heading', { name: '月別集計' }),
  });
  await expect(monthlySummary.getByText('山田 次郎')).toBeVisible();
  await expect(monthlySummary.getByText('山田 太郎')).toHaveCount(0);
});

test('Host closes PIN verification from the visibility action and cancel', async ({
  page,
}) => {
  await loginWithManagedUser(page);

  await page.getByRole('button', { name: '山田 太郎のPINを表示' }).click();
  await expect(
    page.getByRole('button', { name: '本人確認してPINを表示' }),
  ).toBeVisible();

  await page
    .getByRole('button', { name: '山田 太郎のPIN表示を閉じる' })
    .click();
  await expect(
    page.getByRole('button', { name: '本人確認してPINを表示' }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: '山田 太郎のPINを表示' }).click();
  await expect(
    page.getByRole('button', { name: '本人確認してPINを表示' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'キャンセル' }).click();
  await expect(
    page.getByRole('button', { name: '本人確認してPINを表示' }),
  ).toHaveCount(0);
});

test('Host hides a revealed user PIN after visiting settings', async ({
  page,
}) => {
  await loginWithManagedUser(page);

  await page.route('**/api/host/users/user-1/pin', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, pin: '2468' }),
    });
  });

  await page.getByRole('button', { name: '山田 太郎のPINを表示' }).click();
  await completeHostVerification(page, '本人確認してPINを表示');
  await expect(page.getByText('2468')).toBeVisible();

  await page.getByRole('button', { name: '設定' }).click();
  await page.getByLabel('管理画面へ戻る').click();

  await expect(page.getByText('2468')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: '山田 太郎のPINを表示' }),
  ).toBeVisible();
});

test('Host deactivates a managed user through inline verification', async ({
  page,
}) => {
  const state = await loginWithManagedUser(page);
  let deactivationCalled = false;

  await page.route('**/api/host/users/user-1', async (route) => {
    if (route.request().method() !== 'DELETE') {
      await route.fallback();
      return;
    }
    deactivationCalled = true;
    state.setCurrentUser(null);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        deactivated: true,
        userId: 'user-1',
      }),
    });
  });

  await page.getByRole('button', { name: '山田 太郎を利用停止' }).click();
  const panel = page.locator('[data-tna-host-user-deactivation-panel="true"]');
  await expect(panel).toContainText('山田 太郎 を利用停止しますか？');
  await panel.getByRole('button', { name: '利用停止' }).click();

  await completeHostVerification(page, '本人確認して利用停止');
  await expect.poll(() => deactivationCalled).toBe(true);
});
