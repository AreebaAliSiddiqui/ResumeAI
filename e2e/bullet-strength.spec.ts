import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, test } from '@playwright/test';

const RESUME_ID = '00000000-0000-0000-0000-00000000000a';
const JOB_ID = '00000000-0000-0000-0000-0000000000f1';
const WEAK = 'Responsible for billing APIs in Python';
const GOOD = 'Built and maintained billing APIs in Python';
const INVENTED = 'Built billing APIs in Python, cutting costs by 40%';
const PAGE_HTML =
  '<!doctype html><html lang="en"><head><title>Page</title></head><body><main>Preview</main></body></html>';

function strength(text: string, hasJob: boolean) {
  const score = text.startsWith('Responsible') ? 21 : text === GOOD ? 63 : 80;
  const criteria = [
    { key: 'action_verb', label: 'Action verb', score: score > 21 ? 25 : 0, max_score: 25 },
    { key: 'result', label: 'Measurable result', score: 0, max_score: 30 },
    ...(hasJob ? [{ key: 'relevance', label: 'Job relevance', score: 20, max_score: 25 }] : []),
    { key: 'length', label: 'Length', score: 7, max_score: 20 },
  ].map((item) => ({
    ...item,
    level: item.score / item.max_score >= 0.8 ? 'strong' : 'weak',
    message: `Advice on ${item.label.toLowerCase()}.`,
  }));
  const level = score >= 75 ? 'strong' : score >= 50 ? 'fair' : 'weak';
  return { score, level, criteria, matched_terms: [] };
}

async function installMocks(context: BrowserContext): Promise<{ rewrites: number }> {
  const state = { rewrites: 0 };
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
      basics: { name: 'Amelia', location: {}, profiles: [] },
      work: [
        {
          id: 'w1',
          name: 'Northwind',
          position: 'Engineer',
          highlights: [
            { id: 'b1', text: WEAK },
            { id: 'b2', text: 'Reduced latency by 35%' },
            { id: 'b3', text: '' },
          ],
        },
      ],
      education: [],
      skills: [],
      projects: [],
      certificates: [],
      languages: [],
      volunteer: [],
      meta: { schemaVersion: '1.0.0', locale: 'en', sectionOrder: ['basics', 'work'] },
    },
    created_at: '2026-12-29T00:00:00Z',
    updated_at: '2026-12-29T00:00:00Z',
  };
  await context.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  await context.route('**/v1/ai/usage', (route) =>
    route.fulfill({
      json: { limit: 10, used: 1, remaining: 9, resets_at: '2026-12-30T00:00:00Z' },
    }),
  );
  await context.route('**/v1/templates', (route) => route.fulfill({ json: [] }));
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
  await context.route(`**/v1/resumes/${RESUME_ID}`, (route) => {
    if (route.request().method() !== 'PUT') return route.fulfill({ json: resume });
    const body = route.request().postDataJSON() as { version: number };
    return route.fulfill({ json: { ...resume, ...body, version: body.version + 1 } });
  });
  await context.route('**/v1/jobs', (route) =>
    route.fulfill({ json: [{ id: JOB_ID, title: 'Python Engineer', company: 'Contoso' }] }),
  );
  await context.route('**/v1/bullets/score', (route) => {
    const body = route.request().postDataJSON() as {
      bullets: { id: string; text: string }[];
      job_posting_id: string | null;
    };
    const scored = body.bullets.filter((bullet) => bullet.text);
    const entries = scored.map((b) => [b.id, strength(b.text, body.job_posting_id === JOB_ID)]);
    return route.fulfill({ json: { scores: Object.fromEntries(entries) as unknown } });
  });
  await context.route('**/v1/bullets/rewrite', (route) => {
    state.rewrites += 1;
    return route.fulfill({
      json: {
        original_text: WEAK,
        original_strength: strength(WEAK, false),
        rewrites: [
          {
            text: GOOD,
            rationale: 'Starts with an action.',
            status: 'passed',
            flags: [],
            strength: strength(GOOD, false),
          },
          {
            text: INVENTED,
            rationale: '',
            status: 'blocked',
            flags: [
              {
                kind: 'number',
                value: '40%',
                reason: 'Not in the source.',
                source: 'rule',
                confirmed: false,
              },
            ],
            strength: strength(INVENTED, false),
          },
        ],
        privacy: { redactions: {}, provider: 'test', model: 'static', sent_text: WEAK },
      },
    });
  });
  return state;
}

test('scores bullets, explains the score, and applies only a checked rewrite', async ({
  page,
  context,
}) => {
  const state = await installMocks(context);
  await page.goto(`/app/resumes/${RESUME_ID}`);

  const pill = page.getByRole('button', { name: /^Role 1 bullet 1 strength/ });
  await expect(pill).toHaveAccessibleName('Role 1 bullet 1 strength: 21 of 100, weak');
  await expect(page.getByRole('button', { name: /^Role 1 bullet 2 strength: 80/ })).toBeVisible();
  // An empty bullet has nothing to score.
  await expect(page.getByRole('button', { name: /^Role 1 bullet 3 strength/ })).toHaveCount(0);

  await pill.click();
  const panel = page.getByRole('region', { name: 'Bullet Strength' });
  await expect(panel.getByTestId('bullet-strength-score')).toHaveText('21');
  await expect(panel.getByText('Advice on action verb.')).toBeVisible();
  await expect(panel.getByText('Job relevance')).toBeHidden();
  await panel.getByLabel('Compare with job').click();
  await page.getByRole('option', { name: 'Python Engineer · Contoso' }).click();
  await expect(panel.getByText('Job relevance', { exact: true })).toBeVisible();

  await panel.getByRole('button', { name: 'Suggest rewrites' }).click();
  const rewrites = panel.getByRole('list', { name: 'Suggested rewrites' });
  const blocked = rewrites.getByRole('listitem').filter({ hasText: 'Blocked by Truth Guard' });
  await expect(blocked.first()).toContainText('40%: Not in the source.');
  await expect(blocked.getByRole('button')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);

  // The result cost an AI run, so looking at the preview must not lose it.
  await page.getByRole('button', { name: 'Bullet Strength' }).first().click();
  await expect(panel).toBeHidden();
  await pill.click();
  await expect(rewrites).toBeVisible();
  expect(state.rewrites).toBe(1);

  await rewrites.getByRole('button', { name: 'Use this rewrite' }).click();
  await expect(page.getByLabel('Role 1 bullet 1', { exact: true })).toHaveText(GOOD);
  await expect(panel.getByText('Rewrite applied.')).toBeVisible();
  await expect(rewrites).toBeHidden();
  await expect(panel.getByTestId('bullet-strength-score')).toHaveText('63');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Role 1 bullet 1', { exact: true })).toHaveText(WEAK);
  await expect(panel.getByTestId('bullet-strength-score')).toHaveText('21');
});

test('rewrites disappear when the bullet they were made for changes', async ({ page, context }) => {
  await installMocks(context);
  await page.goto(`/app/resumes/${RESUME_ID}`);
  await page.getByRole('button', { name: /^Role 1 bullet 1 strength/ }).click();
  const panel = page.getByRole('region', { name: 'Bullet Strength' });
  await panel.getByRole('button', { name: 'Suggest rewrites' }).click();
  await expect(panel.getByRole('button', { name: 'Use this rewrite' })).toBeVisible();
  await page.getByLabel('Role 1 bullet 1', { exact: true }).fill('Something else entirely');
  await expect(panel.getByRole('button', { name: 'Use this rewrite' })).toBeHidden();
});

test('the panel lists the weakest bullets first on a small screen', async ({ page, context }) => {
  await installMocks(context);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`/app/resumes/${RESUME_ID}`);
  await page.getByRole('button', { name: 'Bullet Strength' }).click();
  const panel = page.getByRole('region', { name: 'Bullet Strength' });
  await expect(panel.getByRole('listitem')).toHaveCount(2);
  await expect(panel.getByRole('listitem').first()).toContainText(WEAK);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await panel.getByRole('button', { name: /Role 1 bullet 1/ }).click();
  await expect(panel.getByTestId('bullet-strength-score')).toHaveText('21');
});
