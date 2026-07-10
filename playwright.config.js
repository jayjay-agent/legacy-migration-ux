import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT || 4173);
const localBaseURL = `http://127.0.0.1:${port}`;
const remoteBaseURL = process.env.BASE_URL?.replace(/\/$/, '');

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: remoteBaseURL || localBaseURL,
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium-1280',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'chromium-1024-responsive',
      use: { browserName: 'chromium', viewport: { width: 1024, height: 768 } },
    },
    {
      name: 'chromium-1440-responsive',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
  ],
  ...(remoteBaseURL
    ? {}
    : {
        webServer: {
          command: `npm run serve -- --port ${port}`,
          url: localBaseURL,
          reuseExistingServer: false,
          timeout: 30_000,
        },
      }),
});
