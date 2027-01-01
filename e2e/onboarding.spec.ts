import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

async function expectAccessible(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function installMocks(context: BrowserContext, status = 'not_started') {
  const state = {
    onboarding: { tour_status: status, tour_step: 0, dismissed_tips: [] as string[] },
    feedback: [] as unknown[],
    feedbackStatus: 201,
    announcement: null as null | Record<string, unknown>,
    samples: 0,
  };
  await context.route('**/api/auth/get-session*', (route) =>
    route.fulfill({
      json: {
        session: { id: 's', token: 't', userId: 'u', expiresAt: '2099-01-01T00:00:00Z' },
        user: { id: 'u', name: 'Jane Doe', email: 'jane@example.com', emailVerified: true },
      },
    }),
  );
  await context.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  await context.route('**/v1/facts*', (route) => route.fulfill({ json: [] }));
  await context.route('**/v1/announcement', (route) => route.fulfill({ json: state.announcement }));
  await context.route('**/v1/feedback', (route) => {
    state.feedback.push(route.request().postDataJSON());
    return route.fulfill({ status: state.feedbackStatus, json: { id: 'f' } });
  });
  await context.route('**/v1/onboarding', (route) => {
    if (route.request().method() === 'PATCH') {
      const change = route.request().postDataJSON() as Record<string, unknown>;
      const { dismiss_tip: tip, reset_tips: reset, ...tour } = change;
      Object.assign(state.onboarding, tour);
      if (reset) state.onboarding.dismissed_tips = [];
      if (typeof tip === 'string') state.onboarding.dismissed_tips.push(tip);
    }
    return route.fulfill({ json: state.onboarding });
  });
  await context.route('**/v1/onboarding/sample-resume', (route) => {
    state.samples += 1;
    return route.fulfill({ status: 201, json: { id: 'sample-1' } });
  });
  return state;
}

test('the tour can be put off, continued, finished and replayed', async ({ page, context }) => {
  const state = await installMocks(context);
  await page.goto('/app');
  const tour = page.getByRole('region', { name: 'Welcome to Tailor' });
  await expect(tour).toBeVisible();
  await expectAccessible(page);
  await tour.getByRole('button', { name: 'Start tour' }).click();
  await expect(page).toHaveURL(/\/app\/resumes$/);
  await expect(page.getByRole('heading', { name: 'Start with a resume' })).toBeFocused();
  await expect(page.locator('aside [data-tour-active]')).toHaveText('Resumes');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('step 3 of 7')).toBeVisible();

  // A reload keeps the place, and so does coming back later.
  await expect.poll(() => state.onboarding.tour_step).toBe(2);
  await page.reload();
  await expect(page.getByText('step 3 of 7')).toBeVisible();
  await page.getByRole('button', { name: 'Later' }).click();
  await expect.poll(() => state.onboarding.tour_status).toBe('paused');
  await page.goto('/app');
  await page.getByRole('button', { name: 'Continue the tour' }).click();
  await expect(page.getByText('step 3 of 7')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('step 2 of 7')).toBeVisible();

  for (let step = 3; step <= 7; step += 1) {
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText(`step ${String(step)} of 7`)).toBeVisible();
  }
  await expect(page).toHaveURL(/\/app\/help$/);
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => state.onboarding.tour_status).toBe('completed');
  await page.getByRole('button', { name: 'Replay the tour' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Tailor' })).toBeVisible();
});

test('a skipped tour stays away', async ({ page, context }) => {
  const state = await installMocks(context);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/app');
  await page.getByRole('button', { name: 'Skip tour' }).click();
  await expect.poll(() => state.onboarding.tour_status).toBe('skipped');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome back!' })).toBeVisible();
  await expect(page.getByText('Guided tour')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Getting started' })).toHaveCount(0);
});

test('tips close for good until they are brought back', async ({ page, context }) => {
  const state = await installMocks(context, 'completed');
  await page.goto('/app/facts');
  await expect(page.getByText('Numbers make the best facts')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Close tip' }).click();
  await expect.poll(() => state.onboarding.dismissed_tips).toEqual(['facts']);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Fact Bank' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Tip' })).toHaveCount(0);
  await page.goto('/app/help');
  await page.getByRole('button', { name: 'Show tips again' }).click();
  await page.goto('/app/facts');
  await expect(page.getByText('Numbers make the best facts')).toBeVisible();
});

test('the sample resume opens in the editor', async ({ page, context }) => {
  const state = await installMocks(context, 'paused');
  await page.goto('/app');
  await page.getByRole('button', { name: 'Try a sample resume' }).click();
  await expect(page).toHaveURL(/\/app\/resumes\/sample-1$/);
  expect(state.samples).toBe(1);
});

test('feedback is sent with the page, and kept when sending fails', async ({ page, context }) => {
  const state = await installMocks(context, 'completed');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/app/facts?fact=secret');
  await page.getByRole('button', { name: 'Open sidebar navigation' }).click();
  await page.getByRole('button', { name: 'Send feedback' }).click();
  const dialog = page.getByRole('dialog', { name: 'Send feedback' });
  await expect(dialog.getByRole('button', { name: 'Send' })).toBeDisabled();
  await dialog.getByText('Idea').click();
  await dialog.getByLabel('Your message').fill('A dark PDF, please.');
  await expectAccessible(page);
  state.feedbackStatus = 500;
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Your message')).toHaveValue('A dark PDF, please.');
  state.feedbackStatus = 201;
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.getByText('Your feedback was sent.')).toBeVisible();
  expect(state.feedback[1]).toEqual({
    category: 'idea',
    message: 'A dark PDF, please.',
    page: '/app/facts',
  });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
});

test('an announcement stays closed until there is a new one', async ({ page, context }) => {
  const state = await installMocks(context, 'completed');
  state.announcement = { id: 'a1', message: 'Maintenance at noon', tone: 'warning' };
  await page.goto('/app');
  const banner = page.getByRole('region', { name: 'Announcement' });
  await expect(banner).toContainText('Maintenance at noon');
  await expectAccessible(page);
  await banner.getByRole('button', { name: 'Close announcement' }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome back!' })).toBeVisible();
  await expect(banner).toHaveCount(0);
  state.announcement = { id: 'a2', message: 'All done', tone: 'info' };
  await page.reload();
  await expect(banner).toContainText('All done');
});

test('the help centre works without an account', async ({ page, context }) => {
  await context.route('**/v1/**', (route) => route.fulfill({ status: 401, json: {} }));
  for (const base of ['/help', '/app/help']) {
    await page.goto(base);
    const guides = page.getByRole('main').getByRole('listitem');
    const all = await guides.count();
    expect(all).toBeGreaterThan(15);
    await expectAccessible(page);
    await page.getByRole('searchbox', { name: 'Search the guides' }).fill('password link');
    await expect(page.getByRole('status').filter({ hasText: 'found' })).toBeVisible();
    await page.getByRole('link', { name: /^Share a resume with a link/ }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/share-a-resume$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Share a resume with a link');
    await expectAccessible(page);
  }
  await page.goto('/help');
  await page.getByRole('searchbox').fill('zzz');
  await expect(page.getByText('No guide matches.')).toBeVisible();
  expect((await page.request.get('/help/unknown')).status()).toBe(404);
});
