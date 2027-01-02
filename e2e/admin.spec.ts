import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

import { signInOnServer } from './support/session';

const SECTIONS = [
  '',
  '/users',
  '/providers',
  '/queue',
  '/abuse',
  '/features',
  '/announcement',
  '/feedback',
  '/audit',
];
const NOW = '2026-12-31T10:00:00Z';
const BOB = {
  id: 'bob',
  name: 'Bob',
  email: 'bob@example.com',
  email_verified: true,
  role: 'user',
  created_at: NOW,
  resumes: 2,
  ai_runs: 9,
  open_flags: 0,
};

async function expectAccessible(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function signIn(context: BrowserContext, role: string): Promise<void> {
  const user = { id: 'alice', name: 'Alice', email: 'alice@example.com', role };
  await signInOnServer(context, user);
  await context.route('**/api/auth/get-session*', (route) =>
    route.fulfill({
      json: {
        session: { id: 's', token: 't', userId: user.id, expiresAt: '2099-01-01T00:00:00Z' },
        user: { ...user, emailVerified: true },
      },
    }),
  );
  await context.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
}

async function mockConsole(context: BrowserContext) {
  const state = {
    fail: false,
    requests: [] as string[],
    bob: { ...BOB },
    announcement: null as null | Record<string, unknown>,
    flags: [] as Record<string, unknown>[],
    abuse: 'open',
    feedback: 'new',
  };
  await context.route('**/v1/announcement', (route) => route.fulfill({ json: state.announcement }));
  await context.route('**/v1/admin/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/v1/admin/', '');
    const method = request.method();
    const body = request.postData() ? (request.postDataJSON() as Record<string, unknown>) : {};
    if (method !== 'GET') state.requests.push(`${method} ${path} ${JSON.stringify(body)}`);
    if (state.fail) return route.fulfill({ status: 500, json: {} });
    const page = (items: unknown[]) => ({ total: items.length, items });
    if (path === 'usage') {
      const count = Number(url.searchParams.get('days'));
      return route.fulfill({
        json: {
          users: 1204,
          new_users: 12,
          resumes: 3100,
          ai_runs: 64,
          ai_users: 9,
          llm_calls: 88,
          input_tokens: 120_000,
          output_tokens: 32_000,
          daily_limit: 10,
          days: Array.from({ length: count }, (_, index) => ({
            day: new Date(Date.UTC(2026, 8, 1 + index)).toISOString().slice(0, 10),
            runs: index % 7,
            active_users: index % 3,
          })),
        },
      });
    }
    if (path === 'providers') {
      const provider = (name: string, health: string, failed: number) => ({
        provider: name,
        health,
        models: ['model-1'],
        calls: 20,
        failed_calls: failed,
        failures: failed ? { rate_limited: failed } : {},
        latency_p50_ms: 840,
        latency_p95_ms: 4200,
        last_success_at: NOW,
        last_failure_at: failed ? NOW : null,
      });
      return route.fulfill({
        json: {
          window_hours: 24,
          providers: [provider('gemini', 'healthy', 0), provider('groq', 'down', 15)],
        },
      });
    }
    if (path === 'queue') {
      const job = {
        id: 'job-1',
        user_id: 'bob',
        job_type: 'quick_tailor',
        status: 'failed',
        error_message: 'Timed out',
        created_at: NOW,
        updated_at: NOW,
      };
      return route.fulfill({
        json: {
          counts: [
            { job_type: 'quick_tailor', status: 'failed', count: 1 },
            { job_type: 'quick_tailor', status: 'queued', count: 2 },
          ],
          oldest_waiting_at: NOW,
          ...page([job]),
        },
      });
    }
    if (path.startsWith('users')) {
      if (method === 'PATCH') state.bob.role = String(body.role);
      const alice = { ...BOB, id: 'alice', email: 'alice@example.com', role: 'admin' };
      const found = [alice, state.bob].filter((user) =>
        user.email.includes(url.searchParams.get('search') ?? ''),
      );
      return route.fulfill({ json: method === 'PATCH' ? state.bob : page(found) });
    }
    if (path.startsWith('abuse-flags')) {
      if (method === 'POST') state.bob.open_flags = 1;
      if (method === 'PATCH') state.abuse = String(body.status);
      const flag = {
        id: 'flag-1',
        user_id: 'bob',
        user_email: 'bob@example.com',
        kind: 'ai_limit',
        detail: 'Reached the daily AI limit on 6 of the last 7 days.',
        status: state.abuse,
        created_at: NOW,
      };
      const wanted = url.searchParams.get('status');
      return route.fulfill({
        json: method === 'GET' ? page(!wanted || wanted === state.abuse ? [flag] : []) : flag,
      });
    }
    if (path.startsWith('feature-flags')) {
      const key = path.split('/')[1];
      if (method === 'GET') return route.fulfill({ json: state.flags });
      state.flags = state.flags.filter((flag) => flag.key !== key);
      if (method === 'DELETE') return route.fulfill({ status: 204 });
      const saved = { key, ...body, updated_at: NOW };
      state.flags.push(saved);
      return route.fulfill({ json: saved });
    }
    if (path === 'announcement') {
      state.announcement =
        method === 'DELETE' ? null : { id: `a${String(Date.now())}`, created_at: NOW, ...body };
      return method === 'DELETE'
        ? route.fulfill({ status: 204 })
        : route.fulfill({ json: state.announcement });
    }
    if (path.startsWith('feedback')) {
      if (method === 'PATCH') state.feedback = String(body.status);
      const item = {
        id: 'f1',
        user_email: 'bob@example.com',
        category: 'idea',
        message: 'A dark PDF, please.',
        page: '/app/resumes',
        status: state.feedback,
        created_at: NOW,
      };
      const wanted = url.searchParams.get('status');
      return route.fulfill({
        json: method === 'GET' ? page(!wanted || wanted === state.feedback ? [item] : []) : item,
      });
    }
    return route.fulfill({
      json: page([
        {
          id: 'e1',
          actor_email: 'alice@example.com',
          action: 'admin.user_role_changed',
          resource_type: 'user',
          resource_id: 'bob',
          metadata: { before: 'user', after: 'admin' },
          created_at: NOW,
        },
        {
          id: 'e2',
          actor_email: null,
          action: 'admin.announcement_removed',
          resource_type: 'announcement',
          resource_id: 'a1',
          metadata: null,
          created_at: NOW,
        },
      ]),
    });
  });
  return state;
}

test('every admin page answers 403 without the admin role', async ({ page, context }) => {
  for (const section of [...SECTIONS, '/unknown']) {
    const response = await page.request.get(`/app/admin${section}`);
    expect(response.status(), section).toBe(403);
    expect(await response.text()).not.toContain('Admin sections');
  }
  await signIn(context, 'user');
  for (const section of SECTIONS) {
    expect((await page.request.get(`/app/admin${section}`)).status(), section).toBe(403);
  }
  // The request of a click inside the app is checked as well.
  const navigation = await page.request.get('/app/admin/users', { headers: { RSC: '1' } });
  expect(await navigation.text()).not.toContain('"section":"users"');

  await page.goto('/app/admin');
  await expect(page.getByRole('heading', { name: 'You do not have access' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Go to Dashboard' }).click();
  await expect(page.getByRole('link', { name: 'Resumes', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin console' })).toHaveCount(0);
});

test('every section is usable, also on a phone and in the dark', async ({ page, context }) => {
  test.slow();
  await signIn(context, 'admin');
  await mockConsole(context);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Admin console' }).click();
  await expect(page.getByRole('heading', { name: 'AI runs per day' })).toBeVisible();
  expect((await page.request.get('/app/admin/unknown')).status()).toBe(404);

  await page.setViewportSize({ width: 360, height: 740 });
  for (const dark of [false, true]) {
    if (dark) await page.evaluate(() => localStorage.setItem('tailor-theme', 'dark'));
    for (const section of SECTIONS) {
      await page.goto(`/app/admin${section}`);
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await expect(page.getByText('Loading…')).toHaveCount(0);
      await expectAccessible(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, section).toBeLessThanOrEqual(0);
    }
  }
});

test('admins find users, change roles and handle flags', async ({ page, context }) => {
  await signIn(context, 'admin');
  const state = await mockConsole(context);
  await page.goto('/app/admin/users');
  await expect(page.getByRole('row')).toHaveCount(3);
  // Nobody can take their own role.
  await expect(page.getByRole('button', { name: /role from alice/ })).toHaveCount(0);

  await page.getByRole('searchbox', { name: 'Name or email' }).fill('bob');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Make admin: bob@example.com' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Make admin' }).click();
  await expect(
    page.getByRole('button', { name: 'Remove admin role from bob@example.com' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Flag bob@example.com' }).click();
  await page.getByLabel('Reason').fill('Shares one account');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Flag account' }).click();
  await expect(page.getByText('Flagged', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Abuse flags' }).click();
  await page.getByRole('button', { name: 'Resolve the flag on bob@example.com' }).click();
  await expect(page.getByText('No flags here.')).toBeVisible();
  expect(state.requests).toEqual([
    'PATCH users/bob {"role":"admin"}',
    'POST abuse-flags {"user_id":"bob","detail":"Shares one account"}',
    'PATCH abuse-flags/flag-1 {"status":"resolved"}',
  ]);
});

test('admins change feature flags, the banner and feedback', async ({ page, context }) => {
  await signIn(context, 'admin');
  const state = await mockConsole(context);
  await page.goto('/app/admin/features');
  await page.getByLabel('Key').fill('new-editor');
  await page.getByLabel('Percentage of users').fill('25');
  await page.getByRole('button', { name: 'Create flag' }).click();
  await page.getByRole('button', { name: 'Turn on new-editor' }).click();
  await expect(page.getByRole('button', { name: 'Turn off new-editor' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete new-editor' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete flag' }).click();
  await expect(page.getByText('There are no flags yet.')).toBeVisible();
  expect(state.requests[1]).toContain('"rollout_percentage":25,"enabled":true');

  await page.getByRole('link', { name: 'Announcement' }).click();
  await page.getByLabel('Message').fill('Maintenance at noon');
  await page.getByRole('button', { name: 'Publish' }).click();
  const banner = page.getByRole('region', { name: 'Announcement', exact: true });
  await expect(banner).toContainText('Maintenance at noon');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(banner).toHaveCount(0);

  await page.getByRole('link', { name: 'Feedback', exact: true }).click();
  await expect(page.getByText('A dark PDF, please.')).toBeVisible();
  await page.getByRole('button', { name: /^Mark as closed/ }).click();
  await expect(page.getByText('No feedback here.')).toBeVisible();
});

test('the console says when something failed', async ({ page, context }) => {
  await signIn(context, 'admin');
  const state = await mockConsole(context);
  state.fail = true;
  await page.goto('/app/admin/audit');
  await expect(page.getByText('Request failed. Please try again.')).toBeVisible();
  state.fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('User role changed')).toBeVisible();
  await expect(page.getByText('Deleted account')).toBeVisible();
});
