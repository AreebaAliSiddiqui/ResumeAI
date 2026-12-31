import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the resume and downloads the PDF', async ({ page }) => {
    const response = await page.goto('/r/open-nojs');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: 'Zoë Fernández' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Experience' })).toBeVisible();
    await expect(page.getByText('Cut p95 latency by 35% with a Redis cache.')).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download PDF' }).click();
    expect((await download).suggestedFilename()).toBe('Resume.pdf');
  });

  test('asks for the password with a plain form', async ({ page }) => {
    await page.goto('/r/locked-nojs');
    await expect(page.getByText('Zoë')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveCount(0);

    await page.getByLabel('Password').fill('wrong');
    await page.getByRole('button', { name: 'Open resume' }).click();
    await expect(page.getByText('That password is not correct.')).toBeVisible();
    await page.getByLabel('Password').fill('too-many');
    await page.getByRole('button', { name: 'Open resume' }).click();
    await expect(page.getByText('Too many attempts.')).toBeVisible();

    await page.getByLabel('Password').fill('correct-horse');
    await page.getByRole('button', { name: 'Open resume' }).click();
    await expect(page).toHaveURL(/\/r\/locked-nojs$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Zoë Fernández' })).toBeVisible();
    const [cookie] = await page.context().cookies(page.url());
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/r/locked-nojs' });
    // The password of one link does not open another one.
    await page.goto('/r/locked-other');
    await expect(page.getByLabel('Password')).toBeVisible();
  });

  test('explains that the PDF is not ready', async ({ page }) => {
    await page.goto('/r/failing');
    await page.getByRole('link', { name: 'Download PDF' }).click();
    await expect(page.getByText('The PDF is not ready yet.')).toBeVisible();
  });
});

test('revoked, expired and malformed links are not found', async ({ request }) => {
  for (const path of ['gone', 'a%2Fb', '%F0%9F%9A%80', 'x'.repeat(40)]) {
    expect((await request.get(`/r/${path}`)).status(), path).toBe(404);
    expect((await request.get(`/r/${path}/resume.pdf`)).status(), path).toBe(404);
  }
  const unlock = await request.post('/r/gone/unlock', { form: { password: 'x' } });
  expect(unlock.status()).toBe(404);
});

test('stays out of search engines unless it is allowed', async ({ page }) => {
  const robots = page.locator('meta[name="robots"]');
  await page.goto('/r/open');
  await expect(robots).toHaveAttribute('content', 'noindex, nofollow');
  await page.goto('/r/locked');
  await expect(robots).toHaveAttribute('content', 'noindex, nofollow');
  await expect(page).toHaveTitle(/^Shared resume/);
  await page.goto('/r/indexed');
  await expect(robots).toHaveAttribute('content', 'index, follow');
});

test('has a social preview image', async ({ page, request }) => {
  const images = new Set<string>();
  for (const slug of ['open', 'locked']) {
    await page.goto(`/r/${slug}`);
    const url = await page.locator('meta[property="og:image"]').first().getAttribute('content');
    const { pathname, search } = new URL(url ?? '');
    expect(pathname).toContain(`/r/${slug}/opengraph-image`);
    const image = await request.get(pathname + search);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toBe('image/png');
    expect(image.headers()['cache-control']).toContain('no-store');
    images.add((await image.body()).toString('base64'));
  }
  // The image of a protected resume does not show the name.
  expect(images.size).toBe(2);
  expect((await request.get('/r/gone/opengraph-image')).status()).toBe(404);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`is accessible at every width in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ['open', 'locked', 'locked?error=wrong', 'open?error=pdf']) {
        await page.goto(`/r/${path}`);
        await expectNoSidewaysScroll(page);
        await expectAccessible(page);
        await page.screenshot({
          path: `test-results/visual-snapshots/share-${path.replace('?error=', '-')}-${colorScheme}-${String(width)}.png`,
          fullPage: true,
        });
      }
    }
  });
}
