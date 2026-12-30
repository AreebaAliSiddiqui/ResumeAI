import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const ID = '00000000-0000-0000-0000-00000000000a';
const TEMPLATES = ['Clean Classic', 'Modern Minimal'].map((name, index) => ({
  id: `00000000-0000-0000-0000-00000000000${String(index + 1)}`,
  slug: name.toLowerCase().replace(' ', '-'),
  name,
  description: null,
  is_default: index === 0,
  layout_config: { accent: '#164534' },
}));

interface Saved {
  version: number;
  template_id: string;
  content: { meta: { style: { pageSize: string } } };
}

async function mockApi(page: Page, contentHeight: number): Promise<{ saves: Saved[] }> {
  const state = { saves: [] as Saved[] };
  const resume = {
    id: ID,
    title: 'Backend CV',
    template_id: null,
    version: 3,
    source_type: 'blank',
    is_archived: false,
    source_text: null,
    confidence: null,
    content: { basics: { name: 'Ada' }, meta: { schemaVersion: '1.0.0', locale: 'en' } },
  };
  await page.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock-jwt' } }));
  await page.route('**/v1/templates', (route) => route.fulfill({ json: TEMPLATES }));
  await page.route(`**/v1/resumes/${ID}`, (route) => {
    if (route.request().method() !== 'PUT') return route.fulfill({ json: resume });
    const body = route.request().postDataJSON() as Saved;
    state.saves.push(body);
    return route.fulfill({ json: { ...resume, ...body, version: body.version + 1 } });
  });
  await page.route('**/v1/render/preview', (route) => {
    const html = (slug: string): string =>
      `<!doctype html><html lang="en"><head><title>${slug}</title><style>*{margin:0;box-sizing:border-box}main{padding:16mm}</style></head>` +
      `<body><main><h1>${slug} page</h1><div style="height:${String(contentHeight)}px"></div></main></body></html>`;
    return route.fulfill({
      json: {
        pages: Object.fromEntries(TEMPLATES.map((t) => [t.slug, html(t.slug)])),
        page_width_mm: 210,
        page_height_mm: 297,
        margin_mm: 16,
      },
    });
  });
  return state;
}

test('design page changes template and style, then exports a PDF', async ({ page }) => {
  const state = await mockApi(page, 100);
  let polls = 0;
  const job = { id: 'job-1', format: 'pdf', error_message: null, filename: 'Backend CV.pdf' };
  await page.route(`**/v1/resumes/${ID}/exports`, (route) =>
    route.fulfill({
      status: 202,
      json: { ...job, status: 'queued', page_count: null, download_url: null },
    }),
  );
  await page.route(`**/v1/resumes/${ID}/exports/job-1`, (route) => {
    polls += 1;
    return route.fulfill({
      json: { ...job, status: 'done', page_count: 1, download_url: '/mock-download' },
    });
  });
  await page.route('**/mock-download', (route) =>
    route.fulfill({
      headers: { 'Content-Disposition': 'attachment; filename="Backend CV.pdf"' },
      body: '%PDF-',
    }),
  );

  await page.goto(`/app/resumes/${ID}/design`);
  const preview = page.frameLocator('iframe[title="Resume preview"]');
  await expect(preview.getByRole('heading', { name: 'clean-classic page' })).toBeVisible();
  await expect(page.getByText('1 page', { exact: true })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);

  await page.getByText('Modern Minimal', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Modern Minimal' })).toBeChecked();
  await expect(preview.getByRole('heading', { name: 'modern-minimal page' })).toBeVisible();
  await page.getByLabel('Page size').click();
  await page.getByRole('option', { name: 'US Letter' }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF' }).click();
  expect((await download).suggestedFilename()).toBe('Backend CV.pdf');
  await expect(page.getByText('Backend CV.pdf is ready (1 page).')).toBeVisible();
  expect(polls).toBeGreaterThan(0);
  expect(state.saves).toHaveLength(1);
  expect(state.saves[0]?.version).toBe(3);
  expect(state.saves[0]?.template_id).toBe(TEMPLATES[1]?.id);
  expect(state.saves[0]?.content.meta.style.pageSize).toBe('Letter');
});

test('design page warns about overflow and reports a failed export', async ({ page }) => {
  await mockApi(page, 1500);
  await page.route(`**/v1/resumes/${ID}/exports`, (route) =>
    route.fulfill({
      status: 202,
      json: {
        id: 'job-2',
        format: 'docx',
        status: 'failed',
        error_message: 'The export service is busy. Please try again in a minute.',
        filename: 'Backend CV.docx',
        page_count: null,
        download_url: null,
      },
    }),
  );
  await page.goto(`/app/resumes/${ID}/design`);
  await expect(page.getByText('Your resume runs to about 2 pages.')).toBeVisible();
  await page.getByRole('button', { name: 'DOCX' }).click();
  // Next to the buttons, not somewhere above the visible part of the page.
  await expect(page.getByText('The export service is busy.')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'DOCX' })).toBeEnabled();
});

test('ATS Lens shows what a parser reads beside the design', async ({ page }) => {
  await mockApi(page, 100);
  const job = { format: 'pdf', error_message: null, filename: 'Backend CV.pdf' };
  await page.route(`**/v1/resumes/${ID}/exports`, (route) =>
    route.fulfill({
      status: 202,
      json: { ...job, id: 'job-3', status: 'done', page_count: 1, download_url: '/mock-download' },
    }),
  );
  let reading = Promise.resolve();
  await page.route(`**/v1/resumes/${ID}/exports/job-3/ats`, async (route) => {
    await reading;
    await route.fulfill({
      json: {
        score: 65,
        page_count: 1,
        lines: ['Ada', 'Engineer', 'Python'].map((text) => ({ page: 1, text })),
        truncated: false,
        flags: [
          {
            kind: 'multi_column',
            title: 'Multi-column layout',
            message: 'Use a single column.',
            penalty: 25,
            pages: [1],
            examples: ['Python'],
          },
          {
            kind: 'missing_field',
            title: 'Email not found',
            message: 'It could not be read back.',
            penalty: 10,
            pages: [],
            examples: [],
          },
        ],
        fields: [
          { key: 'name', label: 'Name', status: 'found', expected: 'Ada', extracted: 'Ada' },
          { key: 'email', label: 'Email', status: 'missing', expected: 'a@b.co', extracted: null },
        ],
      },
    });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/app/resumes/${ID}/design`);
  await page.getByRole('button', { name: 'Check with ATS Lens' }).click();
  const lens = page.getByRole('region', { name: 'ATS Lens' });
  await expect(lens.getByTestId('ats-score')).toHaveText('65');
  await expect(lens.getByRole('heading', { name: 'ATS Lens' })).toBeFocused();
  await expect(lens.getByText('Page 1: “Python”')).toBeVisible();
  await expect(lens.getByRole('row', { name: /Email a@b.co — Missing/ })).toBeVisible();
  await expect(
    lens.getByRole('list', { name: 'Text in reading order' }).getByRole('listitem'),
  ).toHaveText(['Ada', 'Engineer', 'Python']);
  const design = page.locator('iframe[title="Resume preview"]');
  await expect(design).toBeInViewport();
  const [left, right] = [await design.boundingBox(), await lens.boundingBox()];
  expect((left?.x ?? 0) + (left?.width ?? 0) * 0.4).toBeLessThan(right?.x ?? 0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);

  // The report no longer describes the page once the design changes.
  await page.getByRole('button', { name: 'Blue' }).click();
  await expect(lens).toBeHidden();

  // The same goes for a change that is made while the PDF is being read.
  let finish = (): void => undefined;
  reading = new Promise((resolve) => {
    finish = resolve;
  });
  const requested = page.waitForRequest('**/exports/job-3/ats');
  await page.getByRole('button', { name: 'Check with ATS Lens' }).click();
  await requested;
  await page.getByRole('button', { name: 'Purple' }).click();
  finish();
  await expect(page.getByText('The design changed during the check.')).toBeVisible();
  await expect(lens).toBeHidden();
  await page.getByRole('button', { name: 'Check with ATS Lens' }).click();
  await expect(lens.getByTestId('ats-score')).toHaveText('65');
});
