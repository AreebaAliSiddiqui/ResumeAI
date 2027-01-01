import { defineConfig, devices } from '@playwright/test';

const SHARE_API_PORT = '8099';

// Only auth-flow.spec.ts runs against a complete stack that was started for it.
const usesRunningStack = Boolean(process.env.E2E_MAILPIT_URL);

/** Empty values win over apps/web/.env, which can point to real services. */
const NO_REAL_SERVICES = Object.fromEntries(
  [
    'DATABASE_URL',
    'SMTP_HOST',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'TURNSTILE_SECRET_KEY',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
  ].map((name) => [name, '']),
);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
    // A service worker would hide requests from the mocks. offline.spec.ts allows it.
    serviceWorkers: 'block',
    // The browser finds no address outside this computer.
    ...(usesRunningStack
      ? {}
      : {
          launchOptions: {
            args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
          },
        }),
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
      reuseExistingServer: usesRunningStack,
      timeout: 120_000,
      env: {
        ...NO_REAL_SERVICES,
        BETTER_AUTH_SECRET: 'e2e-only-secret-not-used-anywhere-else',
        API_INTERNAL_URL: `http://127.0.0.1:${SHARE_API_PORT}`,
      },
    },
  ],
});
