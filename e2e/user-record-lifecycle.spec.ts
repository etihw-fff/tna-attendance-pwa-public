import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createAuthSessionResponse,
  createUserSession,
} from './helpers/authSession';
import {
  createCompanyPolicyFixture,
  type HostDashboardFixtureRecord,
} from './helpers/hostDashboard';
import { installStandaloneMode } from './helpers/pwa';
import { installLoggedOutLoginRoutes } from './helpers/routes';

const userSession = createUserSession({
  displayName: '山田 太郎',
  companyBreakPresetMinutes: [0, 30, 60],
});

const company = createCompanyPolicyFixture({
  breakPresetMinutes: [0, 30, 60],
});

const initialRecord: HostDashboardFixtureRecord = {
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

const loginWithRecord = async (page: Page) => {
  let records: HostDashboardFixtureRecord[] = [initialRecord];
  let recordsReadCount = 0;

  await installStandaloneMode(page);
  await installLoggedOutLoginRoutes(
    page,
    createAuthSessionResponse(userSession),
  );
  await page.route('**/api/records?**', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    recordsReadCount += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        company,
        locks: [],
        records,
        period: '2026-01',
      }),
    });
  });

  await page.goto('/');
  await page.getByPlaceholder('例：tanaka01').fill('yamada01');
  await page.getByPlaceholder('0000').fill('1234');
  await page.getByRole('button', { name: 'ログイン' }).click();
  await page.getByLabel('履歴の表示月').selectOption('2026-01');
  await page.getByRole('button', { name: /の記録を編集$/ }).click();
  await expect(page.getByText('記録を編集中', { exact: true })).toBeVisible();

  return {
    getRecordsReadCount() {
      return recordsReadCount;
    },
    setRecords(value: HostDashboardFixtureRecord[]) {
      records = value;
    },
  };
};

test('User creates attendance from entry sheet', async ({ page }) => {
  const state = await loginWithRecord(page);
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  const created: HostDashboardFixtureRecord = {
    ...initialRecord,
    id: 'record-2',
    date: '2026-01-16',
    clockIn: '09:30',
    clockOut: '17:30',
    breakMinutes: 30,
    workMinutes: 450,
    regularWorkMinutes: 450,
    updatedAt: 2,
  };
  let submitted: unknown = null;
  await page.route('**/api/records', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    submitted = route.request().postDataJSON();
    state.setRecords([initialRecord, created]);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, record: created }),
    });
  });

  await page.getByRole('button', { name: '勤怠を入力' }).click();
  await page.getByLabel('日付').fill('2026-01-16');
  await page.getByLabel('出勤').fill('09:30');
  await page.getByLabel('退勤').fill('17:30');
  await page.getByLabel('休憩（分）').fill('30');
  await page.getByRole('button', { name: '記録を追加' }).click();

  await expect.poll(() => submitted).not.toBeNull();
  expect(submitted).toEqual({
    companyId: 'company-1',
    userId: 'user-1',
    date: '2026-01-16',
    clockIn: '09:30',
    clockOut: '17:30',
    breakMinutes: 30,
    expectedUpdatedAt: null,
  });
  await expect(page.getByText('09:30 - 17:30', { exact: true })).toBeVisible();
});

test('User edits an existing attendance record from the current-day editor', async ({
  page,
}) => {
  const state = await loginWithRecord(page);
  const initialRecordsReadCount = state.getRecordsReadCount();
  let updateBody: unknown = null;

  await page.route('**/api/records', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    updateBody = route.request().postDataJSON();
    const updated: HostDashboardFixtureRecord = {
      ...initialRecord,
      clockOut: '17:30',
      workMinutes: 450,
      regularWorkMinutes: 450,
      updatedAt: 2,
    };
    state.setRecords([updated]);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, record: updated }),
    });
  });

  await page.getByLabel('退勤').fill('17:30');
  await page.getByRole('button', { name: '記録を更新' }).click();

  await expect.poll(() => updateBody).not.toBeNull();
  expect(updateBody).toEqual({
    companyId: 'company-1',
    userId: 'user-1',
    date: '2026-01-15',
    clockIn: '09:00',
    clockOut: '17:30',
    breakMinutes: 60,
    expectedUpdatedAt: 1,
  });
  await expect
    .poll(() => state.getRecordsReadCount())
    .toBe(initialRecordsReadCount + 1);
  await expect(page.getByText('09:00 - 17:30', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /の詳細を表示$/ }).click();
  await expect(page.getByText('休憩 60分')).toBeVisible();
});

test('User deletes a historical attendance record through the confirmation UI', async ({
  page,
}) => {
  const state = await loginWithRecord(page);
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(page.locator('[data-tna-host-bottom-sheet]')).toHaveCount(0);
  const initialRecordsReadCount = state.getRecordsReadCount();
  const deleteRequests: Array<{
    body: string | null;
    method: string;
    url: string;
  }> = [];

  await page.route('**/api/records/record-1?**', async (route) => {
    if (route.request().method() !== 'DELETE') {
      await route.fallback();
      return;
    }
    deleteRequests.push({
      body: route.request().postData(),
      method: route.request().method(),
      url: route.request().url(),
    });
    state.setRecords([]);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, deleted: true, recordId: 'record-1' }),
    });
  });

  await page.getByRole('button', { name: /の記録を削除$/ }).click();
  const panel = page.locator('[data-tna-user-history-delete-panel="true"]');
  await expect(panel).toContainText('この記録を削除しますか？');
  await panel.getByRole('button', { name: '削除' }).click();

  await expect.poll(() => deleteRequests.length).toBe(1);
  const deleteRequest = deleteRequests[0];
  expect(deleteRequest?.method).toBe('DELETE');
  expect(deleteRequest?.body).toBeNull();
  const deleteUrl = new URL(deleteRequest?.url ?? 'http://invalid.local');
  expect(deleteUrl.pathname).toBe('/api/records/record-1');
  expect(deleteUrl.searchParams.get('companyId')).toBe('company-1');
  expect(deleteUrl.searchParams.get('expectedUpdatedAt')).toBe('1');
  expect([...deleteUrl.searchParams.keys()]).toEqual([
    'companyId',
    'expectedUpdatedAt',
  ]);
  await expect
    .poll(() => state.getRecordsReadCount())
    .toBe(initialRecordsReadCount + 1);
  await expect(page.getByText('この月の記録はありません。')).toBeVisible();
  await expect(page.getByRole('button', { name: /の記録を削除$/ })).toHaveCount(
    0,
  );
});

test('User logs out through the header', async ({ page }) => {
  await loginWithRecord(page);
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  let logoutCount = 0;
  await page.route('**/api/auth/logout', async (route) => {
    logoutCount += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page.getByRole('button', { name: 'ログイン' })).toBeVisible();
  expect(logoutCount).toBe(1);
});
