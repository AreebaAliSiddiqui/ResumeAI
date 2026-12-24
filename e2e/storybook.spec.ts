import { createServer, type Server } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const STORYBOOK_DIR = resolve(process.cwd(), 'packages/ui/storybook-static');
const SNAPSHOT_DIR = resolve(process.cwd(), 'test-results/visual-snapshots');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const CORE_SNAPSHOT_STORIES = new Set([
  'components-button--all-variants',
  'components-input--default',
  'components-badge--all-variants',
  'components-tabs--default',
  'components-stepper--default',
  'components-filedropzone--default',
]);

interface StorybookIndex {
  entries: Record<string, { id: string; title: string; name: string; type: string }>;
}

function startStaticServer(rootDir: string): Promise<{ server: Server; url: string }> {
  return new Promise((resolvePromise) => {
    const server = createServer((req, res) => {
      const reqPath = (req.url ?? '/').split('?')[0] ?? '/';
      let filePath = join(rootDir, reqPath === '/' ? 'index.html' : reqPath);
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        filePath = join(rootDir, 'index.html');
      }
      const ext = extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
      res.end(readFileSync(filePath));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolvePromise({ server, url: `http://127.0.0.1:${String(port)}` });
    });
  });
}

test('every Storybook story passes axe WCAG 2A/2AA and captures light/dark snapshots', async ({
  page,
}) => {
  test.setTimeout(180_000);
  if (!existsSync(join(STORYBOOK_DIR, 'index.json'))) {
    test.skip(true, 'packages/ui/storybook-static not built yet');
    return;
  }

  mkdirSync(SNAPSHOT_DIR, { recursive: true });
  const index = JSON.parse(
    readFileSync(join(STORYBOOK_DIR, 'index.json'), 'utf-8'),
  ) as StorybookIndex;
  const stories = Object.values(index.entries).filter((entry) => entry.type === 'story');
  expect(stories.length).toBeGreaterThan(0);

  const { server, url } = await startStaticServer(STORYBOOK_DIR);
  const violationsReport: Array<{ storyId: string; theme: string; rules: string[] }> = [];

  try {
    for (const story of stories) {
      for (const theme of ['light', 'dark'] as const) {
        await page.goto(`${url}/iframe.html?id=${encodeURIComponent(story.id)}&viewMode=story`, {
          waitUntil: 'networkidle',
        });
        await page.evaluate((t) => {
          if (t === 'dark') {
            document.documentElement.classList.add('dark');
            document.documentElement.dataset.theme = 'dark';
          } else {
            document.documentElement.classList.remove('dark');
            document.documentElement.dataset.theme = 'light';
          }
        }, theme);
        await page.waitForTimeout(80);

        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
        const serious = axe.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        if (serious.length > 0) {
          violationsReport.push({
            storyId: story.id,
            theme,
            rules: serious.map((v) => `${v.id} (${v.impact ?? 'unknown'})`),
          });
        }

        if (CORE_SNAPSHOT_STORIES.has(story.id)) {
          await page.screenshot({
            path: join(SNAPSHOT_DIR, `${story.id}-${theme}.png`),
            fullPage: true,
          });
        }
      }
    }
  } finally {
    server.close();
  }

  expect(violationsReport).toEqual([]);
});
