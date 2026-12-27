import { expect, test } from '@playwright/test';
import { installStandaloneMode } from './helpers/pwa';

test('standalone mobile logged-out user sees login and client validation works', async ({
  page,
}) => {
  await installStandaloneMode(page);

  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        code: 'auth_required',
        error: 'Authentication required',
      }),
    });
  });

  await page.goto('/');

  await expect(page.getByPlaceholder('例：tanaka01')).toBeVisible();
  await expect(page.getByPlaceholder('0000')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ログイン' })).toBeVisible();

  await page.getByRole('button', { name: 'ログイン' }).click();
  const validationAlert = page
    .getByRole('alert')
    .filter({ hasText: 'user名を入力してください' });
  await expect(validationAlert).toHaveText('user名を入力してください');
});
