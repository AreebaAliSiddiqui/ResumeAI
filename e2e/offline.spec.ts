import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

const ID = '00000000-0000-0000-0000-00000000000a';
const PAGE_HTML =
  '<!doctype html><html lang="en"><head><title>Page</title></head><body><main><p>Ada Lovelace, Engineer</p></main></body></html>';

/** `signedIn` can change later, as when a session ends. */
async function installMocks(context: BrowserContext) {
  const state = { signedIn: true };
  await context.route('**/api/auth/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/sign-out')) state.signedIn = false;
    if (path.endsWith('/token')) return route.fulfill({ json: { token: 'mock' } });
    if (!path.endsWith('/get-session')) return route.fulfill({ json: { success: true } });
    const user = { id: 'u', name: 'Ada', email: 'ada@example.com', emailVerified: true };
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    return route.fulfill({
      json: state.signedIn ? { session: { id: 's', userId: 'u', expiresAt }, user } : null,
    });
  });
  await context.route('**/v1/**', (route) => route.fulfill({ status: 404, json: {} }));
  await context.route('**/v1/resumes', (route) =>
    route.fulfill({
      json: [
        {
          id: ID,
          title: 'Backend CV',
          version: 1,
          created_at: '2026-06-01T10:00:00Z',
          updated_at: '2026-06-01T10:00:00Z',
          preview_html: PAGE_HTML,
        },
      ],
    }),
  );
  return state;
}

async function savedCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const request = indexedDB.open('tailor-offline', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('library');
        request.onsuccess = () => {
          const read = request.result.transaction('library').objectStore('library').get('resumes');
          read.onsuccess = () => {
            request.result.close();
            resolve((read.result as { resumes: unknown[] } | undefined)?.resumes.length ?? 0);
          };
        };
      }),
  );
}

async function workerReady(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
}

test('saved resumes open read-only without a connection', async ({ page, context }) => {
  await installMocks(context);
  await page.goto('/app/resumes');
  await expect(page.getByText('Backend CV').first()).toBeVisible();
  await workerReady(page);
  await expect.poll(() => savedCount(page)).toBe(1);

  await context.setOffline(true);
  await expect(page.getByText('You are offline. Changes cannot be saved right now.')).toBeVisible();

  await page.goto('/app/jobs?q=1');
  await expect(page).toHaveURL(/\/offline\?from=%2Fapp%2Fjobs%3Fq%3D1$/);
  await expect(page.getByRole('heading', { name: /You're Offline/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What needs a connection' })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((item) => item.id)).toEqual([]);

  await page.getByRole('button', { name: 'Backend CV' }).click();
  await expect(page.getByRole('heading', { name: 'Backend CV' })).toBeFocused();
  await expect(page.getByText(/^Read only\./)).toBeVisible();
  await expect(
    page.frameLocator('iframe').first().getByText('Ada Lovelace, Engineer'),
  ).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'All saved resumes' }).click();
  await expect(page.getByRole('button', { name: 'Backend CV' })).toBeFocused();

  await context.setOffline(false);
  await expect(page.getByText(/You are back online/)).toBeVisible();
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(page).toHaveURL(/\/app\/jobs\?q=1$/);
});

test('the saved resumes are removed when the session is gone', async ({ page, context }) => {
  const state = await installMocks(context);
  await page.goto('/app/resumes');
  await expect.poll(() => savedCount(page)).toBe(1);
  state.signedIn = false;
  // The list still answers from the mock, so this also covers a late reply.
  await context.route('**/v1/resumes', (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto('/app');
  await expect.poll(() => savedCount(page)).toBe(0);
});

test('the app can be installed', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = (await (await request.get(href ?? '')).json()) as {
    start_url: string;
    display: string;
    icons: { src: string; purpose?: string }[];
  };
  expect(manifest).toMatchObject({ start_url: '/app', display: 'standalone' });
  expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.headers()['content-type']).toBe('image/png');
  }
  const session = await page.context().newCDPSession(page);
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
  // Playwright's contexts are like a private window, where nothing can be installed.
  expect(installabilityErrors.filter((item) => item.errorId !== 'in-incognito')).toEqual([]);
});
