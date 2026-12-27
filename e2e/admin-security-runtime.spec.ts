import { expect, test } from '@playwright/test';
import { installStandaloneMode } from './helpers/pwa';
import { toUnknownRecord } from '../src/utils/unknownRecord';

const session = (id: string, current: boolean) => ({
  id,
  current,
  createdAt: 1_700_000_000_000,
  lastSeenAt: 1_700_000_100_000,
  expiresAt: 1_700_003_600_000,
});

test.beforeEach(async ({ page }) => {
  await installStandaloneMode(page);
});

test('Admin Security revokes other sessions and logs out the current session', async ({
  page,
}) => {
  let sessions = [session('current-1', true), session('other-1', false)];
  const actions: Array<{ method: string; body: unknown }> = [];

  await page.route('**/api/admin/sessions', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, sessions }),
      });
      return;
    }

    const body = route.request().postDataJSON();
    actions.push({ method, body });
    if (method === 'DELETE') {
      const sessionId = String(toUnknownRecord(body).sessionId || '');
      sessions = sessions.filter((item) => item.id !== sessionId);
    }
    if (method === 'POST') {
      sessions = sessions.filter((item) => item.current);
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route('**/api/admin/security-events', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, events: [] }),
    });
  });

  await page.goto('/admin/security');
  await expect(page.getByText('セキュリティ管理')).toBeVisible();
  await expect(page.getByText('別のログイン')).toBeVisible();

  await page.getByRole('button', { name: 'このログインを終了' }).click();
  await expect.poll(() => actions.length).toBe(1);
  expect(actions[0]).toEqual({
    method: 'DELETE',
    body: { sessionId: 'other-1' },
  });
  await expect(page.getByText('別のログイン')).toHaveCount(0);

  sessions = [session('current-1', true), session('other-2', false)];
  await page.reload();
  await expect(page.getByText('別のログイン')).toBeVisible();
  await page.getByRole('button', { name: '他のログインを終了' }).click();
  await expect.poll(() => actions.length).toBe(2);
  expect(actions[1]).toEqual({
    method: 'POST',
    body: { action: 'logout_others' },
  });
  await expect(page.getByText('別のログイン')).toHaveCount(0);

  let logoutCount = 0;
  await page.route('**/api/admin/auth/logout', async (route) => {
    expect(route.request().method()).toBe('POST');
    logoutCount += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByLabel('管理者パスワード')).toBeVisible();
  expect(logoutCount).toBe(1);
});

test('Admin Security regenerates Recovery Codes after sensitive verification', async ({
  page,
}) => {
  let regenerateBody: unknown = null;
  let regenerateCalls = 0;

  await page.route('**/api/admin/sessions', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        sessions: [session('current-1', true)],
      }),
    });
  });
  await page.route('**/api/admin/security-events', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, events: [] }),
    });
  });
  await page.route('**/api/admin/mfa/recovery-codes', async (route) => {
    regenerateCalls += 1;
    regenerateBody = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        recoveryCodes: ['RECOVERY-A', 'RECOVERY-B'],
      }),
    });
  });

  await page.goto('/admin/security');
  await expect(
    page.locator('button', { hasText: '0個をまとめてコピー' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Recovery Codeを再発行' }).click();

  await page.getByRole('button', { name: '本人確認して再発行' }).click();
  const passwordValidationMessage = page.getByText(
    'Adminパスワードを入力してください',
  );
  await expect(passwordValidationMessage).toBeVisible();
  expect(regenerateCalls).toBe(0);

  await page
    .getByLabel('Adminパスワード', { exact: true })
    .fill('AdminPassword12345!');
  await page.getByRole('button', { name: '本人確認して再発行' }).click();
  const mfaValidationMessage = page.getByText(
    'Authenticatorの6桁コードを入力してください',
  );
  await expect(mfaValidationMessage).toBeVisible();
  expect(regenerateCalls).toBe(0);

  await page.getByLabel('Authenticator 6桁コード').fill('123456');
  await page.getByRole('button', { name: '本人確認して再発行' }).click();

  await expect(
    page.getByText('Recovery Codeを再発行しました。以前のCodeは無効です。'),
  ).toBeVisible();
  await expect(page.getByText('RECOVERY-A')).toBeVisible();
  await expect(page.getByText('RECOVERY-B')).toBeVisible();
  expect(regenerateCalls).toBe(1);
  expect(regenerateBody).toEqual({
    adminPassword: 'AdminPassword12345!',
    mfaCode: '123456',
  });
});

test('Admin Security resets MFA and navigates back to Admin login', async ({
  page,
}) => {
  let resetBody: unknown = null;
  let resetCompleted = false;
  let postResetSecurityReads = 0;

  await page.route('**/api/admin/sessions', async (route) => {
    if (resetCompleted) postResetSecurityReads += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        sessions: [session('current-1', true)],
      }),
    });
  });
  await page.route('**/api/admin/security-events', async (route) => {
    if (resetCompleted) postResetSecurityReads += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, events: [] }),
    });
  });
  await page.route('**/api/admin/mfa/reset', async (route) => {
    resetBody = route.request().postDataJSON();
    resetCompleted = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.goto('/admin/security');
  await page.getByRole('button', { name: 'MFAをリセット' }).click();
  await page
    .getByLabel('Adminパスワード', { exact: true })
    .fill('AdminPassword12345!');
  await page.getByLabel('Authenticator 6桁コード').fill('654321');
  await page.getByRole('button', { name: '本人確認してMFAをリセット' }).click();

  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByLabel('管理者パスワード')).toBeVisible();
  expect(postResetSecurityReads).toBe(0);
  expect(resetBody).toEqual({
    adminPassword: 'AdminPassword12345!',
    mfaCode: '654321',
  });
});

test('Admin Security surfaces query failures instead of rendering stale success state', async ({
  page,
}) => {
  await page.route('**/api/admin/sessions', async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        error: 'セキュリティ情報を取得できません',
        code: 'internal_server_error',
      }),
    });
  });
  await page.route('**/api/admin/security-events', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, events: [] }),
    });
  });

  await page.goto('/admin/security');

  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'セキュリティ情報を取得できません' }),
  ).toBeVisible();
  const emptySessionsMessage = page.getByText(
    '有効なAdminログインはありません。',
  );
  const emptyHistoryMessage = page.getByText('セキュリティ履歴はありません。');
  await expect(emptySessionsMessage).toHaveCount(0);
  await expect(emptyHistoryMessage).toHaveCount(0);
});
