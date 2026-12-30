import { defineConfig, devices } from '@playwright/test';

const SHARE_API_PORT = '8099';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'node e2e/support/share-api.mjs',
      url: `http://127.0.0.1:${SHARE_API_PORT}/healthz`,
      reuseExistingServer: !process.env.CI,
      env: { SHARE_API_PORT },
    },
    {
      command: 'pnpm --filter @resumeai/web start',
      url: 'http://127.0.0.1:3000/api/healthz',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        BETTER_AUTH_SECRET: 'e2e-only-secret-not-used-anywhere-else',
        API_INTERNAL_URL: `http://127.0.0.1:${SHARE_API_PORT}`,
      },
    },
  ],
});
