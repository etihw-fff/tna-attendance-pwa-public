import { expect, test } from '@playwright/test';
import {
  createAuthSessionResponse,
  createHostSession,
} from './helpers/authSession';
import { toUnknownRecord } from '../src/utils/unknownRecord';
import {
  createHostDashboardResponse,
  type CompanyPolicyFixture,
  readHostDashboardRequest,
} from './helpers/hostDashboard';
import { installStandaloneMode } from './helpers/pwa';

test('Host saves closing-day, rounding, break and overtime settings through the browser UI', async ({
  page,
}) => {
  const company: CompanyPolicyFixture = {
    id: 'company-1',
    name: 'Test Company',
    planCode: 'small',
    planLabel: 'user数10人以下',
    userLimit: 10,
    closingDayEnabled: true,
    closingDay: null,
    timeRoundingEnabled: true,
    timeRoundingMinutes: 1,
    breakInputMode: 'manual',
    breakPresetMinutes: [0, 30, 60],
    overtimeFeatureEnabled: true,
    overtimeEnabled: false,
    overtimeStartTime: '18:00',
    overtimePolicies: [],
  };
  const bodies: Record<string, unknown> = {};

  await installStandaloneMode(page);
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
      body: JSON.stringify(
        createAuthSessionResponse(
          createHostSession({
            companyClosingDayEnabled: true,
            companyTimeRoundingEnabled: true,
            companyBreakPresetMinutes: [0, 30, 60],
            companyOvertimeFeatureEnabled: true,
          }),
        ),
      ),
    });
  });
  await page.route('**/api/host/dashboard?**', async (route) => {
    const { period } = readHostDashboardRequest(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        createHostDashboardResponse({
          period,
          companyOverrides: company,
        }),
      ),
    });
  });

  await page.route('**/api/host/closing-day-settings', async (route) => {
    const body = toUnknownRecord(route.request().postDataJSON());
    bodies.closingDay = body;
    company.closingDay = Number(body.closingDay);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        settings: { closingDay: company.closingDay },
      }),
    });
  });
  await page.route('**/api/host/time-rounding-settings', async (route) => {
    const body = toUnknownRecord(route.request().postDataJSON());
    bodies.rounding = body;
    company.timeRoundingMinutes = Number(body.timeRoundingMinutes);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        settings: { timeRoundingMinutes: company.timeRoundingMinutes },
      }),
    });
  });
  await page.route('**/api/host/break-settings', async (route) => {
    const body = toUnknownRecord(route.request().postDataJSON());
    bodies.break = body;
    const nextMode = body.breakInputMode;
    if (nextMode !== 'manual' && nextMode !== 'select' && nextMode !== 'both')
      throw new Error('unexpected breakInputMode fixture value');
    company.breakInputMode = nextMode;
    company.breakPresetMinutes = [0, 15, 30, 60];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        settings: {
          breakInputMode: company.breakInputMode,
          breakPresetMinutes: company.breakPresetMinutes,
        },
      }),
    });
  });
  await page.route('**/api/host/overtime-settings', async (route) => {
    const body = toUnknownRecord(route.request().postDataJSON());
    bodies.overtime = body;
    const overtimeStartTime = String(body.overtimeStartTime ?? '');
    const effectiveFrom = String(body.effectiveFrom ?? '');
    company.overtimeEnabled = true;
    company.overtimeStartTime = overtimeStartTime;
    company.overtimePolicies = [
      {
        companyId: 'company-1',
        overtimeEnabled: true,
        overtimeStartTime,
        effectiveFrom,
        revision: 1,
      },
    ];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        settings: {
          overtimeStartTime: company.overtimeStartTime,
          overtimePolicies: company.overtimePolicies,
          reconciliation: {
            status: 'completed',
            policyHistoryReadError: false,
          },
        },
      }),
    });
  });

  await page.goto('/');
  const loginField = page.getByPlaceholder('例：tanaka01');
  await loginField.fill('host01');
  await page.getByPlaceholder('0000').fill('1234');
  await page.getByRole('button', { name: 'ログイン' }).click();
  await page.getByRole('button', { name: '設定' }).click();

  const settingsMenu = page.locator('[data-tna-host-settings-menu]');
  const settingsEntries = settingsMenu.locator(
    '[data-tna-host-settings-entry]',
  );
  await expect(settingsEntries).toHaveCount(5);
  await page.getByRole('button', { name: /締め日設定/ }).click();
  const closingDaySelect = page.getByLabel('締め日');
  await closingDaySelect.selectOption('25');
  await page.getByRole('button', { name: '締め日設定を保存' }).click();
  await expect(page.getByText('締め日設定を更新しました。')).toBeVisible();
  expect(bodies.closingDay).toEqual({
    companyId: 'company-1',
    closingDay: '25',
  });

  await page.getByRole('button', { name: '設定一覧へ戻る' }).click();
  await page.getByRole('button', { name: /勤怠記録の単位/ }).click();
  await page.getByLabel('勤怠記録の単位').selectOption('15');
  await page.getByRole('button', { name: '勤怠記録の単位を保存' }).click();
  await expect(page.getByText('勤怠記録の単位を更新しました。')).toBeVisible();
  expect(bodies.rounding).toEqual({
    companyId: 'company-1',
    timeRoundingMinutes: 15,
  });

  await page.getByRole('button', { name: '設定一覧へ戻る' }).click();
  await page.getByRole('button', { name: /休憩設定/ }).click();
  const breakOptions = page.locator('[data-tna-host-break-option]');
  await expect(breakOptions).toHaveCount(3);
  await page.getByRole('button', { name: /選択 \+ 手入力/ }).click();
  const presets = page.getByLabel('選択肢（分）');
  await presets.fill('15,30,60');
  await page.getByRole('button', { name: '休憩設定を保存' }).click();
  await expect(page.getByText('休憩設定を更新しました。')).toBeVisible();
  expect(bodies.break).toEqual({
    companyId: 'company-1',
    breakInputMode: 'both',
    breakPresetMinutes: '0,15,30,60',
  });

  await page.getByRole('button', { name: '設定一覧へ戻る' }).click();
  await page.getByRole('button', { name: /残業設定/ }).click();
  await page.getByLabel('残業開始時刻').fill('19:00');
  await page.getByLabel('適用開始日').fill('2099-01-01');
  await page.getByRole('button', { name: '残業設定を保存' }).click();
  await expect(
    page.getByText('残業設定を保存し、対象記録の再計算が完了しました。'),
  ).toBeVisible();
  expect(bodies.overtime).toEqual({
    companyId: 'company-1',
    overtimeStartTime: '19:00',
    effectiveFrom: '2099-01-01',
  });
  const history = page.locator('[data-tna-host-overtime-history]');
  await expect(history).toBeVisible();
});

test('Host detailed settings surfaces an API failure without false success feedback', async ({
  page,
}) => {
  await installStandaloneMode(page);
  await page.route('**/api/auth/me', async (route) =>
    route.fulfill({ status: 401, body: JSON.stringify({ ok: false }) }),
  );
  await page.route('**/api/auth/login', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        createAuthSessionResponse(
          createHostSession({
            companyClosingDayEnabled: true,
            companyTimeRoundingEnabled: true,
            companyBreakPresetMinutes: [0, 30, 60],
            companyOvertimeFeatureEnabled: true,
            companyOvertimeEnabled: true,
          }),
        ),
      ),
    }),
  );
  await page.route('**/api/host/dashboard?**', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        createHostDashboardResponse({
          period: readHostDashboardRequest(route.request().url()).period,
          companyOverrides: {
            closingDayEnabled: true,
            timeRoundingEnabled: true,
            breakPresetMinutes: [0, 30, 60],
            overtimeFeatureEnabled: true,
            overtimeEnabled: true,
          },
        }),
      ),
    }),
  );
  await page.route('**/api/host/time-rounding-settings', async (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        error: '設定を保存できません',
        code: 'internal_server_error',
      }),
    }),
  );

  await page.goto('/');
  await page.getByPlaceholder('例：tanaka01').fill('host01');
  await page.getByPlaceholder('0000').fill('1234');
  await page.getByRole('button', { name: 'ログイン' }).click();
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: /勤怠記録の単位/ }).click();
  await page.getByRole('button', { name: '勤怠記録の単位を保存' }).click();

  await expect(page.getByText('設定を保存できません')).toBeVisible();
  await expect(page.getByText('勤怠記録の単位を更新しました。')).toHaveCount(0);
});

test('Host keeps session overtime policy history when the dashboard cannot load', async ({
  page,
}) => {
  const sessionPolicy = {
    companyId: 'company-1',
    effectiveFrom: '2026-07-01',
    overtimeEnabled: true,
    overtimeStartTime: '18:30',
    revision: 1,
  };

  await installStandaloneMode(page);
  await page.route('**/api/auth/me', async (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, code: 'auth_required' }),
    }),
  );
  await page.route('**/api/auth/login', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        createAuthSessionResponse(
          createHostSession({
            companyOvertimeFeatureEnabled: true,
            companyOvertimeEnabled: true,
            companyOvertimeStartTime: sessionPolicy.overtimeStartTime,
            companyOvertimePolicies: [sessionPolicy],
          }),
        ),
      ),
    }),
  );
  await page.route('**/api/host/dashboard?**', async (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        error: 'ダッシュボードを取得できません',
        code: 'internal_server_error',
      }),
    }),
  );
  await page.route('**/api/host/overtime-settings', async (route) => {
    const body = toUnknownRecord(route.request().postDataJSON());
    const overtimeStartTime = String(body.overtimeStartTime ?? '');
    const effectiveFrom = String(body.effectiveFrom ?? '');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        settings: {
          overtimeStartTime,
          overtimePolicies: [
            sessionPolicy,
            {
              companyId: 'company-1',
              effectiveFrom,
              overtimeEnabled: true,
              overtimeStartTime,
              revision: 2,
            },
          ],
          reconciliation: {
            status: 'completed',
            policyHistoryReadError: false,
          },
        },
      }),
    });
  });

  await page.goto('/');
  await page.getByPlaceholder('例：tanaka01').fill('host01');
  await page.getByPlaceholder('0000').fill('1234');
  await page.getByRole('button', { name: 'ログイン' }).click();
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: /残業設定/ }).click();

  await expect(page.getByText('2026-07-01 から')).toBeVisible();
  await expect(page.getByText('18:30', { exact: true })).toBeVisible();

  await page.getByLabel('残業開始時刻').fill('19:15');
  await page.getByRole('button', { name: '残業設定を保存' }).click();
  await expect(
    page.getByText('残業設定を保存し、対象記録の再計算が完了しました。'),
  ).toBeVisible();
  await expect(page.getByText('19:15', { exact: true })).toBeVisible();
});
