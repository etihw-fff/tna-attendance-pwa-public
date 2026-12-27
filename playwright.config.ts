import { defineConfig, devices } from '@playwright/test';

const host = '127.0.0.1';
const configuredPort = Number(process.env.TNA_PLAYWRIGHT_PORT);
const port =
  Number.isInteger(configuredPort) && configuredPort > 0
    ? configuredPort
    : 20_000 + (Number(process.env.GITHUB_RUN_ID || 0) % 10_000);
const baseURL = `http://${host}:${port}`;
const browserMatrixSmoke = /browser-matrix\.smoke\.spec\.ts/;
const desktopGuardSmoke = /desktop-guard\.smoke\.spec\.ts/;
const launchSmoke = /launch\.smoke\.spec\.ts/;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    {
      name: 'chromium-mobile',
      testIgnore: [browserMatrixSmoke, desktopGuardSmoke],
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'webkit-mobile',
      testMatch: [browserMatrixSmoke, launchSmoke],
      use: { ...devices['iPhone 13'] },
    },
    {
      name: 'chromium-desktop',
      testMatch: desktopGuardSmoke,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium-small-mobile',
      testMatch: browserMatrixSmoke,
      use: {
        browserName: 'chromium',
        viewport: { width: 320, height: 568 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: `npm run start -- --hostname ${host} --port ${port}`,
    url: baseURL + '/launch.html',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      TURSO_MANAGEMENT_DB_URL: 'libsql://tna-management-playwright.invalid',
      TURSO_MANAGEMENT_DB_AUTH_TOKEN: 'playwright-test-token',
    },
  },
});
