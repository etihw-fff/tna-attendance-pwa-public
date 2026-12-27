import { expect, test } from '@playwright/test';

test('TNA-T009/T197: standalone launch serves its own CSP, manifest and startup shell', async ({
  page,
}) => {
  const response = await page.goto('/launch.html', {
    waitUntil: 'domcontentloaded',
  });
  expect(response?.status()).toBe(200);
  await expect(
    page.locator('meta[http-equiv="Content-Security-Policy"]'),
  ).toHaveAttribute('content', /object-src 'none'/);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  await expect(page.locator('#tna-boot-loader')).toHaveCount(1);
  await expect(page.locator('main#tna-boot-loader h1')).toHaveText('TNA');
});

test('TNA-T198: failed startup asset leaves a visible retry instruction', async ({
  page,
}) => {
  await page.route('**/standalone/app.css', (route) => route.abort('failed'));
  const response = await page.goto('/launch.html', {
    waitUntil: 'domcontentloaded',
  });
  expect(response?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute(
    'data-tna-launch-error',
    /Unable to load \/standalone\/app\.css/,
  );
  await expect(page.locator('.tna-boot-text')).toHaveText(
    '起動できませんでした。再読み込みしてください',
  );
});
