import { expect, test } from '@playwright/test';
import { installStandaloneMode } from './helpers/pwa';

test('admin password challenge switches from TOTP to Recovery Code and submits it', async ({
  page,
}) => {
  await installStandaloneMode(page);
  let callCount = 0;
  let recoveryRequest: unknown = null;

  await page.route('**/api/admin/auth/login', async (route) => {
    callCount += 1;
    if (callCount === 1) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, mfaRequired: true }),
      });
      return;
    }
    recoveryRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        code: 'invalid_recovery_code',
        error: 'Recovery Codeが違います',
      }),
    });
  });

  await page.goto('/admin/login');
  await page.getByLabel('管理者パスワード').fill('AdminPassword12345!');
  await page.getByRole('button', { name: 'ログイン' }).click();

  await expect(page.getByLabel('Authenticator 6桁コード')).toBeVisible();
  await page.getByRole('button', { name: 'Recovery Codeを使う' }).click();
  await page.getByLabel('非常用Recovery Code').fill('RECOVERY-01');
  await page.getByRole('button', { name: '確認' }).click();

  await expect(
    page.getByRole('alert').filter({ hasText: 'Recovery Codeが違います' }),
  ).toBeVisible();
  expect(recoveryRequest).toEqual({
    password: 'AdminPassword12345!',
    mfaCode: '',
    recoveryCode: 'RECOVERY-01',
  });
});

test('initial admin MFA setup reaches Recovery Code display', async ({
  page,
}) => {
  await installStandaloneMode(page);
  let callCount = 0;
  let setupRequest: unknown = null;

  await page.route('**/api/admin/auth/login', async (route) => {
    callCount += 1;
    if (callCount === 1) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          mfaSetupRequired: true,
          setupSecret: 'SETUPSECRET123',
        }),
      });
      return;
    }
    setupRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        recoveryCodes: ['RECOVERY-A', 'RECOVERY-B'],
      }),
    });
  });

  await page.goto('/admin/login');
  await page.getByLabel('管理者パスワード').fill('AdminPassword12345!');
  await page.getByRole('button', { name: 'ログイン' }).click();

  await expect(page.getByText('SETUPSECRET123')).toBeVisible();
  await page.getByLabel('Authenticator 6桁コード').fill('123456');
  await page.getByRole('button', { name: '確認' }).click();

  await expect(page.getByText('Recovery Codeを保存')).toBeVisible();
  const warning = page.getByText(/今ここで入力するコードではありません/u);
  await expect(warning).toBeVisible();
  await expect(page.getByText('RECOVERY-A')).toBeVisible();
  await expect(page.getByText('RECOVERY-B')).toBeVisible();
  expect(setupRequest).toEqual({
    password: 'AdminPassword12345!',
    mfaCode: '123456',
    recoveryCode: '',
  });
});

test('admin password change submits current password, new password and MFA code', async ({
  page,
}) => {
  await installStandaloneMode(page);
  let requestBody: unknown = null;

  await page.route('**/api/admin/auth/password', async (route) => {
    requestBody = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.goto('/admin/password');
  await page.getByLabel('現在のパスワード').fill('CurrentPassword123!');
  await page
    .getByLabel('新しいパスワード', { exact: true })
    .fill('NewPassword123456!');
  await page
    .getByLabel('新しいパスワード（確認）', { exact: true })
    .fill('NewPassword123456!');
  await page.getByLabel('Authenticator 6桁コード').fill('654321');
  await page.getByRole('button', { name: 'Adminパスワードを変更' }).click();

  await expect(page.getByText('Adminパスワードを変更しました')).toBeVisible();
  expect(requestBody).toEqual({
    adminPassword: 'CurrentPassword123!',
    newPassword: 'NewPassword123456!',
    mfaCode: '654321',
  });
});
