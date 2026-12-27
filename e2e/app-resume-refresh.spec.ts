import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createAuthSessionResponse,
  createHostSession,
  createUserSession,
} from './helpers/authSession';
import {
  createCompanyPolicyFixture,
  createHostDashboardResponse,
  readHostDashboardRequest,
} from './helpers/hostDashboard';
import { installStandaloneMode } from './helpers/pwa';
import { installLoggedOutLoginRoutes } from './helpers/routes';

const hostUser = {
  id: 'user-1',
  companyId: 'company-1',
  displayName: 'テスト社員',
  loginName: 'test-user-1',
  isActive: true,
  createdAt: 1,
  updatedAt: 1,
};

const record = {
  id: 'record-1',
  companyId: 'company-1',
  userId: 'user-1',
  date: '2026-01-15',
  clockIn: '09:00',
  clockOut: '18:00',
  breakMinutes: 60,
  workMinutes: 480,
  regularWorkMinutes: 480,
  overtimeWorkMinutes: 0,
  isIncomplete: false,
  createdAt: 1,
  updatedAt: 1,
};

const login = async (page: Page, role: 'host' | 'user') => {
  await page.goto('/');
  await page.getByPlaceholder('例：tanaka01').fill('test01');
  await page.getByPlaceholder('0000').fill('1234');
  await page.getByRole('button', { name: 'ログイン' }).click();
  if (role === 'host') {
    await expect(page.getByRole('heading', { name: '月別集計' })).toBeVisible();
  } else {
    await expect(
      page.getByRole('heading', { name: '自分の履歴' }),
    ).toBeVisible();
  }
  await expect(
    page.locator('[data-tna-network-busy-indicator]'),
  ).toHaveAttribute('data-busy', 'false');
};

// Mimic the sequence iOS emits when a still-mounted PWA becomes visible.
const simulateForegroundReturn = async (page: Page) => {
  await page.evaluate(() => {
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    document.dispatchEvent(new Event('visibilitychange'));
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new PageTransitionEvent('pageshow'));
  });
};

test('User refreshes once on resume and applies new locks', async ({
  page,
}) => {
  await installStandaloneMode(page);
  await installLoggedOutLoginRoutes(
    page,
    createAuthSessionResponse(createUserSession()),
  );
  const company = createCompanyPolicyFixture();
  let readCount = 0;
  let locked = false;
  await page.route('**/api/records?**', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    readCount += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        company,
        records: [record],
        period: '2026-01',
        locks: locked
          ? [
              {
                companyId: 'company-1',
                period: '2026-01',
                start: '2026-01-01',
                endInclusive: '2026-01-31',
                endExclusive: '2026-02-01',
                lockedByHostId: 'host-1',
                lockedAt: 1,
              },
            ]
          : [],
      }),
    });
  });

  await login(page, 'user');
  await page.getByLabel('履歴の表示月').selectOption('2026-01');
  const baseline = readCount;
  expect(baseline).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(100);
  expect(readCount).toBe(baseline);

  locked = true;
  await simulateForegroundReturn(page);
  await expect.poll(() => readCount).toBe(baseline + 1);
  await expect(
    page.getByText('この締め期間はロックされています', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /の記録を編集$/ }),
  ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: /の記録を削除$/ }),
  ).toBeDisabled();
  await page.waitForTimeout(100);
  expect(readCount).toBe(baseline + 1);

  // A bfcache restore is also one separate, genuine foreground return.
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true }),
    );
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    );
    window.dispatchEvent(new Event('focus'));
  });
  await expect.poll(() => readCount).toBe(baseline + 2);
  await page.waitForTimeout(100);
  expect(readCount).toBe(baseline + 2);

  // Some iOS restores emit visibilitychange and persisted pageshow together.
  // The same resume must still cause only one network request.
  await page.evaluate(() => {
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true }),
    );
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    );
    window.dispatchEvent(new Event('focus'));
  });
  await expect.poll(() => readCount).toBe(baseline + 3);
  await page.waitForTimeout(100);
  expect(readCount).toBe(baseline + 3);
});

test('Host refreshes current dashboard once on resume', async ({ page }) => {
  await installStandaloneMode(page);
  await installLoggedOutLoginRoutes(
    page,
    createAuthSessionResponse(createHostSession()),
  );
  let readCount = 0;
  let extraUser = false;
  await page.route('**/api/host/dashboard?**', async (route) => {
    const { period } = readHostDashboardRequest(route.request().url());
    readCount += 1;
    const users = extraUser
      ? [
          hostUser,
          {
            ...hostUser,
            id: 'user-2',
            displayName: 'テスト社員2',
            loginName: 'test-user-2',
          },
        ]
      : [hostUser];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(createHostDashboardResponse({ period, users })),
    });
  });

  await login(page, 'host');
  await expect(page.locator('[data-tna-monthly-user-card]')).toHaveCount(1);
  const baseline = readCount;
  expect(baseline).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(100);
  expect(readCount).toBe(baseline);

  extraUser = true;
  await simulateForegroundReturn(page);
  await expect.poll(() => readCount).toBe(baseline + 1);
  await expect(page.locator('[data-tna-monthly-user-card]')).toHaveCount(2);
  await page.waitForTimeout(100);
  expect(readCount).toBe(baseline + 1);
});
