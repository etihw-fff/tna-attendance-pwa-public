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
import { expectNoHorizontalOverflow } from './helpers/layout';
import { installStandaloneMode } from './helpers/pwa';
import { waitForAuthenticatedScreenEntrance } from './helpers/screenTransition';
import { installAdminSecurityRoutes } from './helpers/routes';

const company = createCompanyPolicyFixture();

const mockLoggedOut = async (page: Page) => {
  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({ status: 401, body: JSON.stringify({ ok: false }) });
  });
};

const mockLogin = async (page: Page, role: 'user' | 'host') => {
  await page.route('**/api/auth/login', async (route) => {
    const session = role === 'host' ? createHostSession() : createUserSession();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(createAuthSessionResponse(session)),
    });
  });
};

const login = async (page: Page, loginName: string) => {
  await page.goto('/');
  await page.getByPlaceholder('例：tanaka01').fill(loginName);
  await page.getByPlaceholder('0000').fill('1234');
  await page.getByRole('button', { name: 'ログイン' }).click();
};

test.beforeEach(async ({ page }) => {
  await installStandaloneMode(page);
});

test('login surface remains usable without horizontal overflow', async ({
  page,
}) => {
  await mockLoggedOut(page);
  await page.goto('/');

  await expect(page.getByPlaceholder('例：tanaka01')).toBeVisible();
  await expect(page.getByPlaceholder('0000')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ログイン' })).toBeVisible();

  // Validate the actual white line and sweep on WebKit/iPhone and small Chrome.
  const busyBar = page.locator('[data-tna-network-busy-line]');
  await expect(busyBar).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(busyBar).toHaveCSS('filter', 'none');
  await expect(busyBar).toHaveCSS('transform', 'none');
  await expect(busyBar).toHaveCSS('box-shadow', 'none');
  const activeStyles = await busyBar.evaluate((element) => {
    const indicator = element.parentElement;
    if (!indicator) throw new Error('Network indicator is missing');
    const initialBusy = indicator.getAttribute('data-busy');
    indicator.setAttribute('data-busy', 'true');
    const style = getComputedStyle(element);
    const values = {
      duration: style.animationDuration,
      name: style.animationName,
      clip: style.clipPath,
    };
    if (initialBusy === null) indicator.removeAttribute('data-busy');
    else indicator.setAttribute('data-busy', initialBusy);
    return values;
  });
  expect(activeStyles).toMatchObject({
    duration: '0.85s',
    name: 'tna-busy-slide',
  });
  expect(activeStyles.clip).toBe('none');
  await expect(page.locator('[data-tna-ios-top-blur-shield]')).toHaveCSS(
    'height',
    '11px',
  );
  await expectNoHorizontalOverflow(page);
});

test('User attendance representative screen renders across the supported browser matrix', async ({
  page,
}) => {
  await mockLoggedOut(page);
  await mockLogin(page, 'user');
  await page.route('**/api/records?**', async (route) => {
    const period = new URL(route.request().url()).searchParams.get('period');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        company,
        locks: [],
        records: [],
        period,
      }),
    });
  });
  await page.route('**/api/monthly-locks?**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, lock: null }),
    });
  });

  await login(page, 'user01');

  await expect(page.getByRole('heading', { name: '自分の履歴' })).toBeVisible();
  await expect(page.getByText('自分の履歴')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('Host representative dashboard renders across the supported browser matrix', async ({
  page,
}) => {
  await mockLoggedOut(page);
  await mockLogin(page, 'host');
  await page.route('**/api/host/dashboard?**', async (route) => {
    const { period } = readHostDashboardRequest(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        createHostDashboardResponse({ period, companyOverrides: company }),
      ),
    });
  });

  await login(page, 'host01');

  await expect(
    page.getByRole('button', { name: '対象月を選択' }),
  ).toBeVisible();
  await expect(page.getByText('月別集計')).toBeVisible();
  await waitForAuthenticatedScreenEntrance(page);

  const navigation = page.getByRole('navigation', {
    name: 'ホスト管理メニュー',
  });
  const gap = await navigation.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const visibleBottom = window.visualViewport
      ? window.visualViewport.offsetTop + window.visualViewport.height
      : window.innerHeight;
    return visibleBottom - rect.bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(35);
  expect(gap).toBeLessThanOrEqual(50);
  const rightGap = await page
    .locator('[data-tna-host-sheet-trigger]')
    .evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const visibleBottom = window.visualViewport
        ? window.visualViewport.offsetTop + window.visualViewport.height
        : window.innerHeight;
      return visibleBottom - rect.bottom;
    });
  expect(Math.abs(gap - rightGap)).toBeLessThanOrEqual(1);

  const indicator = navigation.locator('[data-tna-host-nav-indicator]');
  const original = await indicator.boundingBox();
  if (!original) throw new Error('Navigation indicator is not visible');
  await navigation.getByRole('button', { name: 'ユーザー管理' }).click();
  await expect
    .poll(async () => {
      const rect = await indicator.boundingBox();
      return rect ? Math.round(rect.x - original.x) : 0;
    })
    .toBe(56);
  await expect(page.getByText('user管理')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('Host scrolls beneath a transparent header on iPhone WebKit and small screens', async ({
  page,
}) => {
  await mockLoggedOut(page);
  await mockLogin(page, 'host');
  await page.route('**/api/host/dashboard?**', async (route) => {
    const { period } = readHostDashboardRequest(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        createHostDashboardResponse({
          period,
          companyOverrides: company,
          users: Array.from({ length: 8 }, (_, index) => ({
            id: `user-${index + 1}`,
            companyId: 'company-1',
            displayName: `テスト社員${index + 1}`,
            loginName: `employee${index + 1}`,
            isActive: true,
            createdAt: 1,
            updatedAt: 1,
          })),
        }),
      ),
    });
  });

  await login(page, 'host01');

  const header = page.locator('[data-tna-overlay-header]');
  const main = page.locator('main[data-tna-host-active-section="monthly"]');
  const number = page.locator('[data-tna-host-period-number]');
  await expect(header).toBeVisible();
  await expect(header).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(header).toHaveCSS('position', 'absolute');
  await expect(header).toHaveClass(/shadow-none/);
  await expect(header.locator('.h-11.w-11')).toHaveClass(/shadow-none/);
  const stacking = await header.evaluate((element) => {
    const scroller = document.querySelector('main.tna-scrollable');
    return {
      header: Number(getComputedStyle(element).zIndex),
      main: scroller ? Number(getComputedStyle(scroller).zIndex) : 0,
    };
  });
  expect(stacking.header).toBeGreaterThan(stacking.main);
  expect(stacking.header).toBeGreaterThan(30);
  await expect(main.locator('[data-tna-monthly-user-card]')).toHaveCount(8);

  const initial = await page.evaluate(() => {
    const header = document.querySelector('[data-tna-overlay-header]');
    const main = document.querySelector('main.tna-scrollable');
    const number = document.querySelector('[data-tna-host-period-number]');
    if (!header || !main || !number) return null;
    return {
      headerTop: header.getBoundingClientRect().top,
      headerBottom: header.getBoundingClientRect().bottom,
      mainTop: main.getBoundingClientRect().top,
      numberTop: number.getBoundingClientRect().top,
    };
  });
  expect(initial).not.toBeNull();
  expect(
    Math.abs((initial?.mainTop ?? 999) - (initial?.headerTop ?? 0)),
  ).toBeLessThanOrEqual(1);
  expect(initial?.numberTop ?? 0).toBeGreaterThan(
    (initial?.headerBottom ?? 0) - 30,
  );

  await main.evaluate((element) => {
    element.scrollTop = 110;
  });
  await expect
    .poll(() => main.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(100);
  const numberBox = await number.boundingBox();
  const headerBox = await header.boundingBox();
  expect(numberBox).not.toBeNull();
  expect(headerBox).not.toBeNull();
  expect(numberBox?.y ?? 999).toBeLessThan(
    (headerBox?.y ?? 0) + (headerBox?.height ?? 0),
  );
  expect((numberBox?.y ?? 0) + (numberBox?.height ?? 0)).toBeGreaterThan(
    headerBox?.y ?? 0,
  );

  const beneathHeaderIsScrollableContent = await main.evaluate((element) => {
    const overlay = document.querySelector('[data-tna-overlay-header]');
    if (!overlay) return false;
    const top = overlay.getBoundingClientRect();
    const beneath = document.elementFromPoint(
      window.innerWidth / 2,
      top.bottom - 8,
    );
    return beneath === element || element.contains(beneath);
  });
  expect(beneathHeaderIsScrollableContent).toBe(true);

  const settingsButton = header.getByRole('button', { name: '設定' });
  const settingsButtonOnTop = await settingsButton.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const topElement = document.elementFromPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    );
    return topElement === button || button.contains(topElement);
  });
  expect(settingsButtonOnTop).toBe(true);

  if (test.info().project.name === 'webkit-mobile-smoke') {
    await page.screenshot({
      path: 'test-results/host-monthly-nav-webkit-transparent-header.png',
    });
  }
  await header.getByRole('button', { name: '設定' }).click();
  await expect(
    page.getByRole('button', { name: '管理画面へ戻る' }).first(),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('Admin Security representative screen renders across the supported browser matrix', async ({
  page,
}) => {
  await installAdminSecurityRoutes(page);

  await page.goto('/admin/security');

  await expect(page.getByText('セキュリティ管理')).toBeVisible();
  await expect(
    page.getByText('非常用Recovery Code', { exact: true }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
