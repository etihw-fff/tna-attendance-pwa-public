import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createAuthSessionResponse,
  createHostSession,
} from './helpers/authSession';
import { installStandaloneMode } from './helpers/pwa';
import {
  createHostDashboardResponse,
  type HostDashboardFixtureLock,
  type HostDashboardFixtureUser,
  readHostDashboardRequest,
} from './helpers/hostDashboard';
import { toUnknownRecord } from '../src/utils/unknownRecord';
import { installLoggedOutLoginRoutes } from './helpers/routes';
import { waitForAuthenticatedScreenEntrance } from './helpers/screenTransition';

const serverCurrentPeriod = '2026-08';

const hostSession = createHostSession({
  companyClosingDayEnabled: true,
  companyTimeRoundingEnabled: true,
  companyBreakPresetMinutes: [0, 30, 60],
  companyOvertimeFeatureEnabled: true,
  companyOvertimeEnabled: true,
});

const dashboardUser: HostDashboardFixtureUser = {
  id: 'user-1',
  companyId: 'company-1',
  displayName: 'User One',
  loginName: 'user01',
  isActive: true,
  createdAt: 1,
  updatedAt: 1,
};

type MonthlyLoginOptions = {
  holdInitialDashboard?: boolean;
  holdLockRequest?: boolean;
  holdRefreshAfterLock?: boolean;
  failRefreshAfterLock?: boolean;
};

const loginHostWithMonthlyState = async (
  page: Page,
  {
    holdInitialDashboard = false,
    holdLockRequest = false,
    holdRefreshAfterLock = false,
    failRefreshAfterLock = false,
  }: MonthlyLoginOptions = {},
) => {
  let lock: HostDashboardFixtureLock | null = null;
  let dashboardRequests = 0;
  let hasCompletedLockRequest = false;
  let releaseInitialDashboard: (() => void) | null = null;
  let releaseLockRequest: (() => void) | null = null;
  let releaseLockRefresh: (() => void) | null = null;
  const lockRequestGate = holdLockRequest
    ? new Promise<void>((resolve) => {
        releaseLockRequest = resolve;
      })
    : null;
  const initialDashboardGate = holdInitialDashboard
    ? new Promise<void>((resolve) => {
        releaseInitialDashboard = resolve;
      })
    : null;
  const lockRefreshGate = holdRefreshAfterLock
    ? new Promise<void>((resolve) => {
        releaseLockRefresh = resolve;
      })
    : null;
  const requestedPeriods: string[] = [];
  const lockRequests: Array<{ method: string; body?: unknown; url: string }> =
    [];

  await installStandaloneMode(page);
  await installLoggedOutLoginRoutes(
    page,
    createAuthSessionResponse(hostSession),
  );
  await page.route('**/api/host/dashboard?**', async (route) => {
    dashboardRequests += 1;
    if (dashboardRequests === 1 && initialDashboardGate) {
      await initialDashboardGate;
    }
    if (hasCompletedLockRequest && lockRefreshGate) {
      await lockRefreshGate;
    }
    if (hasCompletedLockRequest && failRefreshAfterLock) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: '一時的に取得できません' }),
      });
      return;
    }
    const { period } = readHostDashboardRequest(route.request().url());
    requestedPeriods.push(period);
    const recordDate = `${period}-01`;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        createHostDashboardResponse({
          period,
          currentPeriod: serverCurrentPeriod,
          users: [dashboardUser],
          companyOverrides: {
            closingDayEnabled: true,
            timeRoundingEnabled: true,
            breakPresetMinutes: [0, 30, 60],
            overtimeFeatureEnabled: true,
            overtimeEnabled: true,
          },
          records: [
            {
              id: `record-${period}`,
              companyId: 'company-1',
              userId: 'user-1',
              date: recordDate,
              clockIn: '09:00',
              clockOut: '',
              breakMinutes: 60,
              workMinutes: 0,
              regularWorkMinutes: 0,
              overtimeWorkMinutes: 0,
              isIncomplete: true,
              createdAt: 1,
              updatedAt: 1,
            },
          ],
          lock,
        }),
      ),
    });
  });
  await page.route('**/api/monthly-locks**', async (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      const body = toUnknownRecord(route.request().postDataJSON());
      const companyId = String(body.companyId || '');
      const period = String(body.period || '');
      lock = {
        companyId,
        period,
        start: `${period}-01`,
        endInclusive: `${period}-28`,
        endExclusive: `${period}-29`,
        lockedByHostId: 'host-1',
        lockedAt: Date.now(),
      };
      lockRequests.push({ method, body, url: route.request().url() });
      if (lockRequestGate) await lockRequestGate;
      hasCompletedLockRequest = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, lock }),
      });
      return;
    }
    if (method === 'DELETE') {
      lockRequests.push({
        method,
        body: route.request().postData() ?? undefined,
        url: route.request().url(),
      });
      lock = null;
      hasCompletedLockRequest = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, lock: null }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, lock }),
    });
  });

  await page.goto('/');
  await page.getByPlaceholder('例：tanaka01').fill('host01');
  await page.getByPlaceholder('0000').fill('1234');
  await page.getByRole('button', { name: 'ログイン' }).click();
  await expect(page.getByRole('heading', { name: '月別集計' })).toBeVisible();
  await waitForAuthenticatedScreenEntrance(page);

  if (!holdInitialDashboard) {
    const activePeriod = page.locator('[data-tna-host-active-period]');
    await expect(activePeriod).toHaveAttribute(
      'aria-label',
      '対象月 2026年8月',
    );
    await expect(page.locator('[data-tna-host-period-number]')).toHaveText('8');
    await expect(page.locator('[data-tna-host-period-name]')).toHaveText(
      'AOÛT',
    );
    await expect(page.locator('[data-tna-host-period-year]')).toHaveText(
      '2026',
    );
    await expect(page.getByText('未締め', { exact: true })).toBeVisible();
  }

  return {
    get dashboardRequests() {
      return dashboardRequests;
    },
    requestedPeriods,
    lockRequests,
    releaseLockRequest() {
      releaseLockRequest?.();
      releaseLockRequest = null;
    },
    releaseInitialDashboard() {
      releaseInitialDashboard?.();
      releaseInitialDashboard = null;
    },
    releaseLockRefresh() {
      releaseLockRefresh?.();
      releaseLockRefresh = null;
    },
  };
};

test('Host keeps monthly lock state neutral until dashboard status loads', async ({
  page,
}) => {
  const state = await loginHostWithMonthlyState(page, {
    holdInitialDashboard: true,
  });

  const toolbar = page.locator('[data-tna-host-monthly-actions]');
  const download = page.getByRole('button', { name: '月別集計CSVを出力' });
  const reload = page.getByRole('button', { name: '再読み込み' });
  await expect(toolbar).toBeVisible();
  await expect(download).toBeDisabled();
  await expect(reload).toBeDisabled();
  // Web fonts load independently of the initial dashboard. Measure both
  // states after typography settles, not during a font swap.
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const before = await download.boundingBox();
  await expect(page.getByText('締め状態を読み込み中')).toBeVisible();
  await expect(page.getByRole('slider', { name: '締め状態' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expect(page.getByText('未締め', { exact: true })).toHaveCount(0);

  state.releaseInitialDashboard();
  await expect(page.getByText('未締め', { exact: true })).toBeVisible();
  await expect(download).toBeEnabled();
  await expect(reload).toBeEnabled();
  const after = await download.boundingBox();
  expect(before).not.toBeNull();
  expect(after).not.toBeNull();
  expect(Math.abs((before?.x ?? 0) - (after?.x ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.abs((before?.y ?? 0) - (after?.y ?? 0))).toBeLessThanOrEqual(1);
  const downloadBox = await download.boundingBox();
  const reloadBox = await reload.boundingBox();
  expect(reloadBox?.x ?? 0).toBeGreaterThan(
    (downloadBox?.x ?? 0) + (downloadBox?.width ?? 0),
  );
});

test('Host downloads summary and User CSV files', async ({ page }) => {
  await loginHostWithMonthlyState(page);
  const logged: unknown[] = [];
  await page.route('**/api/export-logs', async (route) => {
    const request = toUnknownRecord(route.request().postDataJSON());
    logged.push(request);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        exportLog: {
          id: 'export-' + logged.length,
          companyId: request.companyId,
          period: request.period,
          exportType: request.exportType,
          targetUserId: request.targetUserId ?? null,
          createdAt: 1,
        },
      }),
    });
  });

  const summaryEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: '月別集計CSVを出力' }).click();
  const summary = await summaryEvent;
  expect(summary.suggestedFilename()).toBe('attendance-summary-2026-08.csv');

  await page.getByRole('button', { name: /User One/u }).click();
  const userButton = page.getByRole('button', {
    name: 'User Oneの月別記録CSVを出力',
  });
  await expect(userButton).toBeVisible();
  const userEvent = page.waitForEvent('download');
  await userButton.click();
  const userCsv = await userEvent;
  expect(userCsv.suggestedFilename()).toBe(
    'attendance-records-2026-08-user01-user-1.csv',
  );
  expect(await summary.failure()).toBeNull();
  expect(await userCsv.failure()).toBeNull();
  await expect.poll(() => logged.length).toBe(2);
  expect(logged).toEqual([
    { companyId: 'company-1', period: '2026-08', exportType: 'summary' },
    {
      companyId: 'company-1',
      period: '2026-08',
      exportType: 'records',
      targetUserId: 'user-1',
    },
  ]);
});

test('Host logs out through the header', async ({ page }) => {
  await loginHostWithMonthlyState(page);
  let logoutCount = 0;
  await page.route('**/api/auth/logout', async (route) => {
    expect(route.request().method()).toBe('POST');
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

const swipePeriodLock = async (
  page: Page,
  direction: 'left' | 'right',
  fraction = 1,
) => {
  const slider = page.getByRole('slider', { name: '締め状態' });
  const track = page.locator('[data-tna-period-lock-track]');
  const handleBox = await slider.boundingBox();
  const trackBox = await track.boundingBox();
  if (!handleBox || !trackBox) throw new Error('Monthly swipe rail is missing');
  const travel = trackBox.width - handleBox.width - 12;
  const startX =
    direction === 'left'
      ? trackBox.x + trackBox.width - handleBox.width / 2 - 6
      : trackBox.x + handleBox.width / 2 + 6;
  const y = handleBox.y + handleBox.height / 2;
  const endX = startX + (direction === 'left' ? -1 : 1) * travel * fraction;

  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(endX, y, { steps: 8 });
  await page.mouse.up();
};

test('Host closes and reopens a monthly period with a directional swipe and no confirmation', async ({
  page,
}) => {
  const state = await loginHostWithMonthlyState(page);
  const slider = page.getByRole('slider', { name: '締め状態' });
  const rail = page.locator('[data-tna-period-lock-track]');

  await expect(rail).toHaveAttribute('data-lock-state', 'unlocked');
  await expect(page.getByText('userごとの勤務状況')).toHaveCount(0);
  await slider.click();
  expect(state.lockRequests).toHaveLength(0);

  // Dragging only part way must not modify the current period.
  await swipePeriodLock(page, 'left', 0.4);
  await expect(rail).toHaveAttribute('data-lock-state', 'unlocked');
  expect(state.lockRequests).toHaveLength(0);

  await swipePeriodLock(page, 'left');
  await expect.poll(() => state.lockRequests.length).toBe(1);
  await expect(rail).toHaveAttribute('data-lock-state', 'locked');
  await expect(page.getByText('締め済み', { exact: true })).toBeVisible();
  await expect(page.getByText(/この締め期間をロックします/)).toHaveCount(0);
  const postRequest = state.lockRequests[0];
  expect(postRequest?.method).toBe('POST');
  expect(postRequest?.body).toEqual({
    companyId: 'company-1',
    period: '2026-08',
  });
  const postUrl = new URL(postRequest?.url ?? 'http://invalid.local');
  expect(postUrl.pathname).toBe('/api/monthly-locks');
  expect(Object.fromEntries(postUrl.searchParams)).toEqual({});

  await swipePeriodLock(page, 'right');
  await expect.poll(() => state.lockRequests.length).toBe(2);
  await expect(rail).toHaveAttribute('data-lock-state', 'unlocked');
  await expect(page.getByText('未締め', { exact: true })).toBeVisible();
  const deleteRequest = state.lockRequests[1];
  expect(deleteRequest?.method).toBe('DELETE');
  expect(deleteRequest?.body).toBeUndefined();
  const deleteUrl = new URL(deleteRequest?.url ?? 'http://invalid.local');
  expect(deleteUrl.pathname).toBe('/api/monthly-locks');
  expect(Object.fromEntries(deleteUrl.searchParams)).toEqual({
    companyId: 'company-1',
    period: '2026-08',
  });
});

test('Host only reports a completed lock after the automatic refresh finishes', async ({
  page,
}) => {
  const state = await loginHostWithMonthlyState(page, {
    holdLockRequest: true,
    holdRefreshAfterLock: true,
  });
  const slider = page.getByRole('slider', { name: '締め状態' });
  const reload = page.getByRole('button', { name: '再読み込み' });
  const download = page.getByRole('button', { name: '月別集計CSVを出力' });
  const globalBar = page.locator('[data-tna-network-busy-indicator]');
  const previous = page.getByRole('button', { name: '前の月' });
  const next = page.getByRole('button', { name: '次の月' });
  const monthPicker = page.getByRole('button', { name: '対象月を選択' });
  const settings = page.getByRole('button', { name: '設定' });
  const users = page.getByRole('button', { name: 'ユーザー管理' });
  const dashboardRequestsBeforeLock = state.dashboardRequests;

  await swipePeriodLock(page, 'left');
  await expect.poll(() => state.lockRequests.length).toBe(1);
  await expect(page.getByText('締め中', { exact: true })).toBeVisible();
  await expect(slider).toHaveAttribute('aria-disabled', 'true');
  await expect(reload).toBeDisabled();
  await expect(reload).not.toHaveAttribute('aria-busy', 'true');
  await expect(download).toBeDisabled();
  await expect(previous).toBeDisabled();
  await expect(next).toBeDisabled();
  await expect(monthPicker).toBeDisabled();
  await expect(settings).toBeDisabled();
  await expect(users).toBeDisabled();

  // Disabled controls cannot change the target month or cancel its refresh.
  await previous.evaluate((button) => {
    if (button instanceof HTMLButtonElement) button.click();
  });
  await reload.evaluate((button) => {
    if (button instanceof HTMLButtonElement) button.click();
  });
  expect(state.dashboardRequests).toBe(dashboardRequestsBeforeLock);
  await expect(page.locator('[data-tna-host-active-period]')).toHaveAttribute(
    'aria-label',
    '対象月 2026年8月',
  );

  state.releaseLockRequest();
  await expect
    .poll(() => state.dashboardRequests)
    .toBeGreaterThan(dashboardRequestsBeforeLock);
  await expect(page.getByText('更新中', { exact: true })).toBeVisible();
  await expect(slider).toHaveAttribute('aria-disabled', 'true');
  await expect(reload).toHaveAttribute('aria-busy', 'true');
  await expect(reload).toBeDisabled();
  await expect(previous).toBeDisabled();
  await expect(monthPicker).toBeDisabled();
  await expect(settings).toBeDisabled();
  await expect(users).toBeDisabled();
  await expect(globalBar).toHaveAttribute('data-busy', 'true');
  await expect(download).toBeDisabled();
  await expect(page.getByText('締め済み', { exact: true })).toHaveCount(0);

  state.releaseLockRefresh();
  await expect(page.getByText('締め済み', { exact: true })).toBeVisible();
  await expect(slider).toHaveAttribute('aria-disabled', 'false');
  await expect(reload).not.toHaveAttribute('aria-busy', 'true');
  await expect(reload).toBeEnabled();
  await expect(previous).toBeEnabled();
  await expect(monthPicker).toBeEnabled();
  await expect(settings).toBeEnabled();
  await expect(users).toBeEnabled();
  await expect(globalBar).toHaveAttribute('data-busy', 'false');

  // Returning to the affected month must never briefly show a stale lock.
  await previous.click();
  await expect(page.locator('[data-tna-host-active-period]')).toHaveAttribute(
    'aria-label',
    '対象月 2026年7月',
  );
  await page.evaluate(() => {
    document.documentElement.dataset.tnaLockFlicker = 'false';
    const monitor = () => {
      const label = document
        .querySelector('[data-tna-host-active-period]')
        ?.getAttribute('aria-label');
      const lockState = document
        .querySelector('[data-tna-period-lock-track]')
        ?.getAttribute('data-lock-state');
      if (label === '対象月 2026年8月' && lockState === 'unlocked') {
        document.documentElement.dataset.tnaLockFlicker = 'true';
      }
    };
    new MutationObserver(monitor).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  });
  await next.click();
  await expect(page.locator('[data-tna-host-active-period]')).toHaveAttribute(
    'aria-label',
    '対象月 2026年8月',
  );
  await expect(page.getByText('締め済み', { exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute(
    'data-tna-lock-flicker',
    'false',
  );
});

test('Host retains the saved lock when the following dashboard refresh fails', async ({
  page,
}) => {
  const state = await loginHostWithMonthlyState(page, {
    failRefreshAfterLock: true,
  });
  await swipePeriodLock(page, 'left');
  await expect.poll(() => state.lockRequests.length).toBe(1);
  await expect(page.getByText('締め済み', { exact: true })).toBeVisible({
    timeout: 20000,
  });
  await expect(
    page.getByText(
      '締め状態は保存されましたが、情報を再取得できませんでした。再読み込みしてください。',
    ),
  ).toBeVisible();
  await expect(page.getByRole('slider', { name: '締め状態' })).toHaveAttribute(
    'aria-disabled',
    'false',
  );
});

test('Host prevents repeated lock requests while a swipe is saving', async ({
  page,
}) => {
  const state = await loginHostWithMonthlyState(page, {
    holdLockRequest: true,
  });
  const slider = page.getByRole('slider', { name: '締め状態' });

  await swipePeriodLock(page, 'left');
  await expect.poll(() => state.lockRequests.length).toBe(1);
  await expect(slider).toHaveAttribute('aria-disabled', 'true');
  await swipePeriodLock(page, 'right');
  expect(state.lockRequests).toHaveLength(1);

  state.releaseLockRequest();
  await expect(page.getByText('締め済み', { exact: true })).toBeVisible();
  expect(state.lockRequests).toHaveLength(1);
});

test('Host cancels an incomplete swipe without opening a confirmation sheet', async ({
  page,
}) => {
  const state = await loginHostWithMonthlyState(page);
  await swipePeriodLock(page, 'left', 0.45);
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByTitle('管理画面へ戻る').click();

  await expect(page.getByRole('slider', { name: '締め状態' })).toHaveAttribute(
    'aria-valuetext',
    '未締め',
  );
  expect(state.lockRequests).toHaveLength(0);
});

test('Host rapid month arrow taps use the last selected period and respect the current upper limit', async ({
  page,
}) => {
  const state = await loginHostWithMonthlyState(page);
  const previous = page.getByRole('button', { name: '前の月' });
  const next = page.getByRole('button', { name: '次の月' });

  await expect(previous).toBeEnabled();
  await expect(next).toBeDisabled();

  // Dispatch multiple taps within one JavaScript task to catch stale-render closures.
  await previous.evaluate((button) => {
    for (let i = 0; i < 3; i += 1) {
      if (button instanceof HTMLButtonElement) button.click();
    }
  });

  await expect(page.locator('[data-tna-host-period-number]')).toHaveText('5');
  await expect(page.locator('[data-tna-host-period-name]')).toHaveText('MAI');
  await expect
    .poll(() => state.requestedPeriods.includes('2026-05'))
    .toBe(true);

  await next.evaluate((button) => {
    for (let i = 0; i < 7; i += 1) {
      if (button instanceof HTMLButtonElement) button.click();
    }
  });

  await expect(page.locator('[data-tna-host-period-number]')).toHaveText('8');
  await expect(page.locator('[data-tna-host-period-name]')).toHaveText('AOÛT');
  await expect(next).toBeDisabled();
  await expect
    .poll(() => state.requestedPeriods.includes('2026-08'))
    .toBe(true);

  await previous.click();
  await expect(page.locator('[data-tna-host-period-name]')).toHaveText(
    'JUILLET',
  );
  await page.getByRole('button', { name: '対象月を選択' }).click();
  await expect(
    page.getByRole('dialog', { name: '対象月を選択' }).getByLabel('対象月'),
  ).toHaveValue('2026-07');
});

test('Host shows unfinished attendance in the month and user records', async ({
  page,
}) => {
  await loginHostWithMonthlyState(page);

  await expect(page.locator('[data-tna-host-incomplete-notice]')).toContainText(
    '退勤未入力の記録が1件あります。',
  );
  await expect(page.getByText('未完了 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /User One/u }).click();
  const card = page.locator('[data-tna-host-attendance-record-card]');
  await expect(card).toBeVisible();
  await expect(card.getByText('未完了')).toBeVisible();
  await expect(card.getByText('未確定')).toBeVisible();
  await expect(card.getByText('休憩 60分')).toBeVisible();
});

test('Host monthly management changes period, warns about incomplete records and refreshes', async ({
  page,
}) => {
  const state = await loginHostWithMonthlyState(page);

  await expect(page.getByText(/退勤未入力の記録が1件あります/)).toBeVisible();
  await page.getByRole('button', { name: '対象月を選択' }).click();
  const monthSheet = page.getByRole('dialog', { name: '対象月を選択' });
  const monthInput = monthSheet.getByLabel('対象月');
  await monthInput.fill('2026-07');
  await monthSheet.getByRole('button', { name: '決定' }).click();

  await expect
    .poll(() => state.requestedPeriods.includes('2026-07'))
    .toBe(true);
  await expect(page.getByText(/退勤未入力の記録が1件あります/)).toBeVisible();

  await page.getByRole('button', { name: '対象月を選択' }).click();
  const reopenedSheet = page.getByRole('dialog', { name: '対象月を選択' });
  await reopenedSheet.getByLabel('対象月').fill('');
  await expect(
    reopenedSheet.getByRole('button', { name: '決定' }),
  ).toBeDisabled();
  await reopenedSheet.getByRole('button', { name: '閉じる' }).click();
  await expect(page.locator('[data-tna-host-active-period]')).toHaveAttribute(
    'aria-label',
    '対象月 2026年7月',
  );
  await expect(page.locator('[data-tna-host-period-number]')).toHaveText('7');
  await expect(page.locator('[data-tna-host-period-name]')).toHaveText(
    'JUILLET',
  );

  const beforeRefresh = state.dashboardRequests;
  await page.getByRole('button', { name: '再読み込み' }).click();
  await expect
    .poll(() => state.dashboardRequests)
    .toBeGreaterThan(beforeRefresh);
});
