import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expectNoHorizontalOverflow } from './helpers/layout';
import { installStandaloneMode } from './helpers/pwa';

const expectDesktopGuard = async (page: Page) => {
  await expect(
    page.getByRole('heading', {
      name: 'スマホ・タブレットでご利用ください',
    }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'このアプリはタッチ操作のスマホ・タブレット専用です。PCでは利用できません。',
    ),
  ).toBeVisible();
  const card = page.locator('[data-tna-device-access-card]');
  await expect(card).toBeVisible();
  await expectNoHorizontalOverflow(page);
};

test.beforeEach(async ({ page }) => {
  await installStandaloneMode(page);
});

test('desktop root renders the unsupported-device guard without overflow', async ({
  page,
}) => {
  await page.goto('/');
  await expectDesktopGuard(page);
});

test('desktop Admin route renders the unsupported-device guard without overflow', async ({
  page,
}) => {
  await page.goto('/admin/security');
  await expectDesktopGuard(page);
});
