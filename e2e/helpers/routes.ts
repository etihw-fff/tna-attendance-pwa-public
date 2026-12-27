import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

type AdminSecurityRoutesOptions = {
  sessions?: unknown[];
  events?: unknown[];
};

export const installLoggedOutLoginRoutes = async (
  page: Page,
  loginResponse: unknown,
): Promise<void> => {
  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, code: 'auth_required' }),
    });
  });
  await page.route('**/api/auth/login', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(loginResponse),
    });
  });
};

export const installSuccessfulHostReauthRoute = async (
  page: Page,
): Promise<void> => {
  await page.route('**/api/auth/reauth', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
};

export const installAdminSecurityRoutes = async (
  page: Page,
  { sessions = [], events = [] }: AdminSecurityRoutesOptions = {},
): Promise<void> => {
  await page.route('**/api/admin/sessions', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, sessions }),
    });
  });
  await page.route('**/api/admin/security-events', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, events }),
    });
  });
};

export const completeHostVerification = async (
  page: Page,
  confirmButtonName: string,
): Promise<void> => {
  const panel = page
    .locator('[data-tna-sensitive-panel="host"]')
    .filter({ has: page.getByRole('button', { name: confirmButtonName }) });
  await expect(panel).toBeVisible();
  await panel.getByPlaceholder('0000').fill('1234');
  await panel.getByRole('button', { name: confirmButtonName }).click();
};
