import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const PUBLIC = [
  '/',
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password?token=x',
  '/verify-email',
  '/two-factor',
  '/unsubscribe?token=x',
  '/extension/connect',
  '/help',
  '/help/install-and-offline',
  '/privacy',
  '/terms',
  '/offline',
  '/not-a-page',
];
// Without a session or data. The specs of each feature check these pages with data.
const WORKSPACE = [
  '/app',
  '/app/resumes',
  '/app/resumes/tree',
  '/app/resumes/compare',
  '/app/jobs',
  '/app/applications',
  '/app/facts',
  '/app/tailor',
  '/app/tailor/runs',
  '/app/settings',
  '/app/help',
  '/app/privacy',
  '/app/terms',
];

for (const [name, colorScheme, width] of [
  ['light', 'light', 1280],
  ['dark', 'dark', 1280],
  ['phone', 'light', 360],
] as const) {
  for (const [area, paths] of Object.entries({ public: PUBLIC, workspace: WORKSPACE })) {
    test(`${area} pages meet WCAG 2.2 AA (${name})`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.route('**/v1/**', (route) =>
        route.fulfill({ status: 503, json: { detail: 'Not available.' } }),
      );
      const problems: string[] = [];
      for (const path of paths) {
        await page.goto(path, { waitUntil: 'networkidle' });
        const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        for (const item of violations) {
          problems.push(`${path}: ${item.id} ${item.nodes.map((node) => node.html).join(' ')}`);
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        if (overflow > 0) problems.push(`${path}: scrolls sideways by ${String(overflow)}px`);
        expect.soft(await page.title(), path).not.toBe('');
      }
      expect(problems).toEqual([]);
    });
  }
}
