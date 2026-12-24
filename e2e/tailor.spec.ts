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

test('app shell renders dashboard with sample data badge and responsive drawer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/app');
  await expect(page.getByRole('heading', { name: /Welcome back!/i })).toBeVisible();
  await expect(page.getByText('Sample data', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Open sidebar navigation/i }).click();
  await expect(page.getByRole('navigation', { name: /Workspace navigation/i })).toBeVisible();

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious).toEqual([]);
});

test('keyboard navigation reaches main interactive controls', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const firstFocus = await page.evaluate(() => document.activeElement?.textContent?.trim());
  expect(firstFocus).toContain('Skip to main content');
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
