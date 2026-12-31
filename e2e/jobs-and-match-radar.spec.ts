import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, test } from '@playwright/test';

const RESUME_ID = '00000000-0000-0000-0000-00000000000a';
const JOB_ID = '00000000-0000-0000-0000-0000000000f1';
const PAGE_HTML =
  '<!doctype html><html lang="en"><head><title>Page</title></head><body><main>Preview</main></body></html>';
const SECTIONS = 'basics,work,education,skills,projects,certificates,languages,volunteer'.split(
  ',',
);

interface MockJob {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  source_url: string | null;
  source_type: string;
  description: string;
  requirements: {
    id: string;
    text: string;
    priority: 'must_have' | 'nice_to_have';
    keywords: string[];
  }[];
  privacy: null;
  must_have_count: number;
  nice_to_have_count: number;
  created_at: string;
  updated_at: string;
}

async function installMocks(
  context: BrowserContext,
  { usedLlm = true } = {},
): Promise<{ jobs: MockJob[] }> {
  const jobs: MockJob[] = [
    {
      id: JOB_ID,
      title: 'Senior Python Engineer',
      company: 'Contoso',
      location: 'Remote',
      source_url: null,
      source_type: 'text',
      description: 'Must have: Python, PostgreSQL, Kubernetes.',
      requirements: [
        { id: 'req-1', text: 'Python', priority: 'must_have', keywords: ['Python'] },
        { id: 'req-2', text: 'Kubernetes', priority: 'must_have', keywords: ['Kubernetes'] },
        { id: 'req-3', text: 'AWS', priority: 'nice_to_have', keywords: ['AWS'] },
      ],
      privacy: null,
      must_have_count: 2,
      nice_to_have_count: 1,
      created_at: '2026-12-29T00:00:00Z',
      updated_at: '2026-12-29T00:00:00Z',
    },
  ];

  const resume = {
    id: RESUME_ID,
    title: 'Backend CV',
    template_id: null,
    version: 2,
    source_type: 'blank',
    is_archived: false,
    source_text: null,
    confidence: null,
    content: {
      basics: { name: 'Amelia', summary: 'Backend engineer', location: {}, profiles: [] },
      work: [
        {
          id: 'w1',
          name: 'Northwind',
          position: 'Backend Engineer',
          highlights: [
            { id: 'b1', text: 'Built REST APIs in Python and FastAPI' },
            { id: 'b2', text: 'Migrated services to PostgreSQL 15' },
          ],
        },
      ],
      education: [],
      skills: [{ id: 's1', name: 'Languages', keywords: ['Python', 'SQL'] }],
      projects: [],
      certificates: [],
      languages: [],
      volunteer: [],
      meta: { schemaVersion: '1.0.0', locale: 'en', sectionOrder: SECTIONS },
    },
    created_at: '2026-12-29T00:00:00Z',
    updated_at: '2026-12-29T00:00:00Z',
    preview_html: PAGE_HTML,
  };

  await context.route('**/api/auth/token', (route) =>
    route.fulfill({ json: { token: 'mock-jwt' } }),
  );
  await context.route('**/v1/ai/usage', (route) =>
    route.fulfill({
      json: { limit: 10, used: 1, remaining: 9, resets_at: '2026-12-30T00:00:00Z' },
    }),
  );
  await context.route('**/v1/templates', (route) =>
    route.fulfill({
      json: [
        {
          id: '00000000-0000-0000-0000-000000000001',
          slug: 'clean-classic',
          name: 'Clean Classic',
          description: null,
          is_default: true,
          layout_config: { accent: '#164534' },
        },
      ],
    }),
  );
  await context.route('**/v1/render/preview', (route) =>
    route.fulfill({
      json: {
        pages: { 'clean-classic': PAGE_HTML },
        page_width_mm: 210,
        page_height_mm: 297,
        margin_mm: 16,
      },
    }),
  );
  await context.route(`**/v1/resumes/${RESUME_ID}`, (route) => route.fulfill({ json: resume }));
  await context.route('**/v1/jobs/fetch-url', (route) => {
    const { url } = route.request().postDataJSON() as { url: string };
    if (url.includes('127.0.0.1') || url.includes('localhost')) {
      return route.fulfill({
        status: 422,
        json: { detail: 'Refusing to fetch localhost or private network addresses.' },
      });
    }
    return route.fulfill({
      json: {
        url,
        final_url: url,
        title: 'Staff Data Engineer',
        company: 'Fabrikam',
        location: 'Berlin',
        description: 'Must have: Python, Airflow, dbt.',
      },
    });
  });
  await context.route(/\/v1\/jobs(\?.*)?$/, (route) => {
    if (route.request().method() === 'GET') {
      const url = new URL(route.request().url());
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      const matched = q
        ? jobs.filter((job) =>
            [job.title, job.company ?? '', job.location ?? '', job.description].some((val) =>
              val.toLowerCase().includes(q),
            ),
          )
        : jobs;
      return route.fulfill({ json: matched });
    }
    const body = route.request().postDataJSON() as {
      title?: string;
      company?: string;
      location?: string;
      description?: string;
      url?: string;
    };
    const created: MockJob = {
      id: '00000000-0000-0000-0000-0000000000f2',
      title: body.title ?? 'Untitled',
      company: body.company ?? null,
      location: body.location ?? null,
      source_url: body.url ?? null,
      source_type: body.url ? 'url' : 'text',
      description: body.description ?? '',
      requirements: [{ id: 'req-1', text: 'Python', priority: 'must_have', keywords: ['Python'] }],
      privacy: null,
      must_have_count: 1,
      nice_to_have_count: 0,
      created_at: '2026-12-29T00:00:00Z',
      updated_at: '2026-12-29T00:00:00Z',
    };
    jobs.unshift(created);
    return route.fulfill({ status: 201, json: created });
  });
  await context.route(/\/v1\/jobs\/[0-9a-f-]+$/, (route) => {
    const id = route.request().url().split('/').pop() ?? '';
    if (route.request().method() === 'DELETE') {
      const idx = jobs.findIndex((j) => j.id === id);
      if (idx !== -1) jobs.splice(idx, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    const found = jobs.find((j) => j.id === id);
    return found ? route.fulfill({ json: found }) : route.fulfill({ status: 404, json: {} });
  });
  await context.route(/\/v1\/jobs\/[0-9a-f-]+\/match/, (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ status: 404, json: { detail: 'Not found' } });
    }
    return route.fulfill({
      json: {
        id: '00000000-0000-0000-0000-0000000000m1',
        job_posting_id: JOB_ID,
        resume_id: RESUME_ID,
        resume_version: 2,
        job_title: 'Senior Python Engineer',
        job_company: 'Contoso',
        score: 50,
        explanation: 'Strong Python evidence; missing Kubernetes and AWS.',
        counts: {
          must_have_met: 1,
          must_have_partial: 0,
          must_have_missing: 1,
          nice_to_have_met: 0,
          nice_to_have_partial: 0,
          nice_to_have_missing: 1,
        },
        requirements: [
          {
            requirement_id: 'req-1',
            text: 'Python',
            priority: 'must_have',
            status: 'met',
            reason: 'Direct Python API experience in role 1.',
            best_similarity: 0.91,
            evidence: [
              {
                chunk_id: 'c1',
                field_path: 'work.0.highlights.0',
                section: 'work',
                label: 'Role #1 · Bullet 1',
                snippet: 'Built REST APIs in Python and FastAPI',
                similarity: 0.91,
              },
            ],
          },
          {
            requirement_id: 'req-2',
            text: 'Kubernetes',
            priority: 'must_have',
            status: 'missing',
            reason: 'No Kubernetes evidence found.',
            best_similarity: 0.31,
            evidence: [],
          },
          {
            requirement_id: 'req-3',
            text: 'AWS',
            priority: 'nice_to_have',
            status: 'missing',
            reason: 'No AWS evidence found.',
            best_similarity: 0.25,
            evidence: [],
          },
        ],
        used_llm: usedLlm,
        privacy: null,
        updated_at: '2026-12-29T00:00:00Z',
      },
    });
  });

  return { jobs };
}

test('imports a job via URL, searches library, deletes, and passes axe', async ({
  page,
  context,
}) => {
  await installMocks(context);
  await page.goto('/app/jobs');
  await expect(page.getByRole('heading', { name: 'Jobs', level: 1 })).toBeVisible();
  await expect(page.getByText('Senior Python Engineer')).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);

  // URL import SSRF error
  await page.getByRole('tab', { name: 'Import from URL' }).click();
  await page.getByLabel('Job posting URL').fill('http://127.0.0.1:8000/internal');
  await page.getByRole('button', { name: 'Fetch & Clean' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Refusing to fetch localhost' }),
  ).toBeVisible();

  // Valid URL import populates metadata and saves
  await page.getByLabel('Job posting URL').fill('https://fabrikam.example/jobs/data-eng');
  await page.getByRole('button', { name: 'Fetch & Clean' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Staff Data Engineer');
  await expect(page.getByLabel('Company')).toHaveValue('Fabrikam');
  await page.getByRole('button', { name: 'Save Job' }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Staff Data Engineer' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'Staff Data Engineer', exact: true }),
  ).toBeVisible();

  // Search filters cards
  await page.getByLabel('Search jobs').fill('Contoso');
  await expect(page.getByRole('button', { name: 'Staff Data Engineer', exact: true })).toBeHidden();

  // A match in the description only is shown too
  await page.getByLabel('Search jobs').fill('Airflow');
  await expect(
    page.getByRole('button', { name: 'Staff Data Engineer', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Senior Python Engineer', exact: true }),
  ).toBeHidden();

  // A search without results can be cleared
  await page.getByLabel('Search jobs').fill('zzz');
  await expect(page.getByText('No jobs match “zzz”.')).toBeVisible();
  await page.getByLabel('Search jobs').fill('');
  await expect(page.getByLabel('Search jobs')).toBeFocused();
  await expect(
    page.getByRole('button', { name: 'Staff Data Engineer', exact: true }),
  ).toBeVisible();

  // Delete asks first, then removes the card
  const deleteButton = page.getByRole('button', {
    name: 'Delete Senior Python Engineer',
    exact: true,
  });
  await deleteButton.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(deleteButton).toBeFocused();
  await deleteButton.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete job' }).click();
  await expect(
    page.getByRole('button', { name: 'Senior Python Engineer', exact: true }),
  ).toBeHidden();
});

test('Match Radar scores resume, filters requirements, and jumps to evidence line', async ({
  page,
  context,
}) => {
  await installMocks(context);
  await page.goto(`/app/resumes/${RESUME_ID}`);
  await page.getByRole('button', { name: 'Match Radar' }).first().click();

  const radar = page.getByRole('region', { name: 'Match Radar' });
  await radar.getByRole('button', { name: 'Run Match Radar' }).click();
  await expect(radar.getByTestId('match-radar-score')).toHaveText('50%');
  await expect(
    radar.getByText('Strong Python evidence; missing Kubernetes and AWS.'),
  ).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);

  // Filter chips
  await radar.getByRole('button', { name: 'Missing (2)' }).click();
  await expect(radar.getByText('Kubernetes', { exact: true })).toBeVisible();
  await expect(radar.getByText('Built REST APIs in Python and FastAPI')).toBeHidden();

  await radar.getByRole('button', { name: 'All (3)' }).click();
  await radar.getByRole('button', { name: /Role #1 · Bullet 1/ }).click();

  // Clicking evidence focuses the corresponding bullet in the editor outline
  const bullet = page.getByLabel('Role 1 bullet 1', { exact: true });
  await expect(bullet).toBeFocused();
});

test('Match Radar says when a result was made without AI', async ({ page, context }) => {
  await installMocks(context, { usedLlm: false });
  await page.goto(`/app/resumes/${RESUME_ID}`);
  await page.getByRole('button', { name: 'Match Radar' }).first().click();

  const radar = page.getByRole('region', { name: 'Match Radar' });
  await radar.getByRole('button', { name: 'Run Match Radar' }).click();
  await expect(radar.getByText('This result was made without AI')).toBeVisible();
});

test('a second fetched page replaces the first, but not typed text', async ({ page, context }) => {
  await installMocks(context);
  await context.route('**/v1/jobs/fetch-url', (route) => {
    const { url } = route.request().postDataJSON() as { url: string };
    const name = url.endsWith('/a') ? 'A' : 'B';
    return route.fulfill({
      json: {
        url,
        final_url: url,
        title: `Job ${name}`,
        company: `Company ${name}`,
        location: null,
        description: `Must have: skill ${name}`,
      },
    });
  });
  await page.goto('/app/jobs');
  await page.getByRole('tab', { name: 'Import from URL' }).click();
  await page.getByLabel('Job posting URL').fill('https://x.example/a');
  await page.getByRole('button', { name: 'Fetch & Clean' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Job A');
  await page.getByLabel('Company').fill('Typed Company');

  // Changing the link drops the old page's text, so it cannot be saved under the new link
  await page.getByLabel('Job posting URL').fill('https://x.example/b');
  await expect(page.getByLabel('Job description')).toHaveValue('');
  await page.getByRole('button', { name: 'Fetch & Clean' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Job B');
  await expect(page.getByLabel('Company')).toHaveValue('Typed Company');
});

test('a failed job list is not shown as an empty library', async ({ page, context }) => {
  await installMocks(context);
  let fail = true;
  await context.route(/\/v1\/jobs$/, (route) =>
    fail ? route.fulfill({ status: 500, json: {} }) : route.fallback(),
  );
  await page.goto('/app/jobs');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.getByText('No saved jobs yet')).toBeHidden();
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(
    page.getByRole('button', { name: 'Senior Python Engineer', exact: true }),
  ).toBeVisible();
});

test('a slow Match Radar result does not show under another job', async ({ page, context }) => {
  const { jobs } = await installMocks(context);
  const first = jobs[0];
  if (!first) throw new Error('no job');
  jobs.push({ ...first, id: '00000000-0000-0000-0000-0000000000f3', title: 'Other Job' });
  let finish = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await context.route(/\/match$/, async (route) => {
    await gate;
    return route.fallback();
  });
  await page.goto(`/app/resumes/${RESUME_ID}`);
  await page.getByRole('button', { name: 'Match Radar' }).first().click();
  const radar = page.getByRole('region', { name: 'Match Radar' });
  const select = radar.getByRole('combobox', { name: 'Target job posting' });
  await radar.getByRole('button', { name: 'Run Match Radar' }).click();
  await expect(radar.getByRole('button', { name: 'Analyzing…' })).toBeFocused();

  await select.click();
  await page.getByRole('option', { name: /Other Job/ }).click();
  const answered = page.waitForResponse(/\/match$/);
  finish();
  await answered;
  await expect(radar.getByRole('button', { name: 'Run Match Radar' })).toBeVisible();
  await expect(radar.getByTestId('match-radar-score')).toBeHidden();

  await select.click();
  await page.getByRole('option', { name: /Senior Python Engineer/ }).click();
  await expect(radar.getByTestId('match-radar-score')).toHaveText('50%');
});

test('Match Radar fits small screens and keeps the resume title readable', async ({
  page,
  context,
}) => {
  await installMocks(context);
  for (const width of [360, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/app/resumes/${RESUME_ID}`);
    await page.getByRole('button', { name: 'Match Radar' }).last().click();
    await expect(page.getByRole('region', { name: 'Match Radar' })).toBeVisible();
    const title = await page.getByLabel('Resume title').boundingBox();
    expect(title?.width).toBeGreaterThan(120);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  }
});

test('evidence that was deleted is explained, also on a small screen', async ({
  page,
  context,
}) => {
  await installMocks(context);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`/app/resumes/${RESUME_ID}`);
  await page.getByLabel('Role 1 bullet 1', { exact: true }).fill('Something else entirely');
  await page.getByRole('button', { name: 'Match Radar' }).click();
  const radar = page.getByRole('region', { name: 'Match Radar' });
  // The mock has no PUT for this resume, but answers it with the saved version.
  await radar.getByRole('button', { name: /Run Match Radar|Re-run Match/ }).click();
  await radar.getByRole('button', { name: /Role #1 · Bullet 1/ }).click();
  await expect(page.getByText('This line has changed since the analysis.')).toBeInViewport();
});

test('a link with a job opens the resume in Match Radar with that job', async ({
  page,
  context,
}) => {
  const { jobs } = await installMocks(context);
  const saved = { ...jobs[0], id: '00000000-0000-0000-0000-0000000000f2', title: 'Data Analyst' };
  jobs.push(saved as MockJob);
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/app/resumes/${RESUME_ID}?job=${saved.id}`);
    await expect(page.getByRole('heading', { name: 'Match Radar' })).toBeVisible();
    await expect(page.getByRole('combobox').filter({ hasText: 'Data Analyst' })).toBeVisible();
  }
});
