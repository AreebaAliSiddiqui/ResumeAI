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

async function installMocks(context: BrowserContext): Promise<{ jobs: MockJob[] }> {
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
        used_llm: true,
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
  await page.getByLabel('Search jobs').fill('');

  // Delete removes card
  await page.getByRole('button', { name: 'Delete Senior Python Engineer', exact: true }).click();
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
