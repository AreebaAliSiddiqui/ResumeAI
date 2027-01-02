import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const viewports = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-360', width: 360, height: 780 },
] as const;

for (const vp of viewports) {
  test(`landing page renders cleanly at ${vp.name} in light and dark`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Tailor Your Documents with Precision/i }),
    ).toBeVisible();

    // Wait for hero animation to settle so contrast checks evaluate final states
    await expect(page.getByText(/Cut checkout API p95 latency 38%/i)).toBeVisible({
      timeout: 5000,
    });
    await page.waitForTimeout(450);

    // Ensure no horizontal overflow
    const overflowLight = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflowLight).toBe(false);

    // Accessibility check (light)
    const axeLight = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const seriousLight = axeLight.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(seriousLight).toEqual([]);

    // Switch to dark theme, wait for CSS color transitions to finish, and re-check
    await page.getByRole('button', { name: /Switch to dark theme/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.waitForTimeout(350);

    const axeDark = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const seriousDark = axeDark.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(seriousDark).toEqual([]);
  });
}

test('hero shows static After state under prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByText(/Cut checkout API p95 latency 38%/i)).toBeVisible();
});

test('dashboard shows the data of the account, and the drawer opens on a phone', async ({
  page,
}) => {
  const now = new Date().toISOString();
  const lists = {
    resumes: [{ id: 'r1', title: 'Platform engineer', created_at: now, updated_at: now }],
    jobs: [{ id: 'j1', created_at: now }],
    applications: [
      { id: 'a1', status: 'interview', created_at: now },
      { id: 'a2', status: 'saved', created_at: '2020-01-01T12:00:00Z' },
    ],
  };
  await page.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  for (const [name, json] of Object.entries(lists)) {
    await page.route(`**/v1/${name}`, (route) => route.fulfill({ json }));
  }
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/app');
  await expect(page.getByRole('heading', { name: /Welcome back!/i })).toBeVisible();
  const figures = page.getByRole('region', { name: 'Your figures' });
  await expect(figures.getByRole('link', { name: 'Resumes 1' })).toBeVisible();
  await expect(figures.getByRole('link', { name: 'Applications 2' })).toBeVisible();
  await expect(figures.getByRole('link', { name: 'Interviews and offers 1' })).toBeVisible();
  await expect(page.getByText('3 resumes, jobs and applications added')).toBeVisible();
  await expect(page.getByRole('link', { name: /Platform engineer/ })).toHaveAttribute(
    'href',
    '/app/resumes/r1',
  );

  await page.getByRole('button', { name: /Open sidebar navigation/i }).click();
  await expect(page.getByRole('navigation', { name: /Workspace navigation/i })).toBeVisible();

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious).toEqual([]);
});

test('keyboard navigation works across nav, theme toggle, FAQ accordion, and app shell drawer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // 1. Skip link
  await page.keyboard.press('Tab');
  const firstFocus = await page.evaluate(() => document.activeElement?.textContent?.trim());
  expect(firstFocus).toContain('Skip to main content');

  // 2. Focus theme toggle and activate via keyboard Enter
  const themeBtn = page.getByRole('button', { name: /Switch to dark theme/i });
  await themeBtn.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveClass(/dark/);

  // 3. Navigate FAQ accordion with keyboard
  const faqTrigger = page.getByRole('button', { name: /Can I use Tailor for free\?/i });
  await faqTrigger.focus();
  await expect(faqTrigger).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(faqTrigger).toHaveAttribute('aria-expanded', 'true');

  // 4. App shell: Ctrl+K focuses search input, drawer opens & closes via keyboard
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/app', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('searchbox', { name: /Search documents/i })).toBeFocused();

  const drawerBtn = page.getByRole('button', { name: /Open sidebar navigation/i });
  await drawerBtn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: /Workspace navigation/i })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: /Workspace navigation/i })).toBeHidden();
});

test('offline Try Again button reloads the page', async ({ page }) => {
  await page.goto('/offline');
  await page.evaluate(() => {
    (window as unknown as { __marker?: string }).__marker = 'before-reload';
  });
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    page.getByRole('button', { name: /Try Again/i }).click(),
  ]);
  const marker = await page.evaluate(() => (window as unknown as { __marker?: string }).__marker);
  expect(marker).toBeUndefined();
});

test('legal, offline, and 404 pages render', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: /Privacy Policy/i })).toBeVisible();
  await expect(page.getByText(/Google Gemini/i).first()).toBeVisible();

  await page.goto('/terms');
  await expect(page.getByRole('heading', { name: /Terms of Service/i })).toBeVisible();

  await page.goto('/offline');
  await expect(page.getByRole('heading', { name: /You're Offline/i })).toBeVisible();

  await page.goto('/does-not-exist-404');
  await expect(page.getByRole('heading', { name: /Page Not Found/i })).toBeVisible();
});
