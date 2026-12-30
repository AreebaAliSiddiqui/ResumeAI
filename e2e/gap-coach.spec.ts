import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const RESUME_ID = '00000000-0000-0000-0000-00000000000a';
const JOB_ID = '00000000-0000-0000-0000-0000000000f1';
const NOW = '2026-12-29T00:00:00Z';
const GOOD = 'Moved 3 services to Kubernetes';
const INVENTED = 'Moved 3 services to Kubernetes, cutting costs by 40%';
const PRIVACY = { redactions: {}, provider: 'test', model: 'static', sent_text: 'x' };
const PAGE_HTML =
  '<!doctype html><html lang="en"><head><title>Page</title></head><body><main>Preview</main></body></html>';

interface Bullet {
  id: string;
  text: string;
  factIds?: string[];
}
interface MockFact {
  id: string;
  text: string;
  question: string | null;
  requirement: string | null;
}

/** A small server: facts and the resume are kept, and Match Radar reads the saved resume. */
async function installMocks(context: BrowserContext, { secondRole = false } = {}) {
  const state = { facts: [] as MockFact[], failSaves: false, nextId: 1 };
  const strength = { score: 60, level: 'fair', criteria: [], matched_terms: [] };
  let resume = {
    id: RESUME_ID,
    title: 'Backend CV',
    template_id: null,
    version: 1,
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
          highlights: [{ id: 'b1', text: 'Built APIs in Python' }] as Bullet[],
        },
        ...(secondRole
          ? [{ id: 'w2', name: 'Contoso', position: 'Developer', highlights: [] as Bullet[] }]
          : []),
      ],
      education: [],
      skills: [],
      projects: [],
      certificates: [],
      languages: [],
      volunteer: [],
      meta: { schemaVersion: '1.0.0', locale: 'en', sectionOrder: ['basics', 'work'] },
    },
    created_at: NOW,
    updated_at: NOW,
  };
  await context.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  await context.route('**/v1/ai/usage', (route) =>
    route.fulfill({
      json: { limit: 10, used: 1, remaining: 9, resets_at: '2026-12-30T00:00:00Z' },
    }),
  );
  await context.route('**/v1/templates', (route) => route.fulfill({ json: [] }));
  await context.route('**/v1/bullets/score', (route) => route.fulfill({ json: { scores: {} } }));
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
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as Pick<typeof resume, 'content'>;
      resume = { ...resume, content: body.content, version: resume.version + 1 };
    }
    return route.fulfill({ json: resume });
  });
  await context.route('**/v1/jobs', (route) =>
    route.fulfill({ json: [{ id: JOB_ID, title: 'SRE', company: 'Contoso' }] }),
  );
  await context.route(/\/v1\/jobs\/[0-9a-f-]+\/match/, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 404, json: {} });
    const met = resume.content.work[0]?.highlights.some((b) => b.text.includes('Kubernetes'));
    const counts = { must_have_partial: 0, nice_to_have_met: 0, nice_to_have_partial: 0 };
    return route.fulfill({
      json: {
        id: 'm1',
        job_posting_id: JOB_ID,
        resume_id: RESUME_ID,
        resume_version: resume.version,
        job_title: 'SRE',
        job_company: 'Contoso',
        score: met ? 100 : 0,
        explanation: 'Explained.',
        counts: {
          ...counts,
          nice_to_have_missing: 0,
          must_have_met: met ? 1 : 0,
          must_have_missing: met ? 0 : 1,
        },
        requirements: [
          {
            requirement_id: 'k',
            text: 'Kubernetes',
            priority: 'must_have',
            status: met ? 'met' : 'missing',
            reason: 'Reason.',
            best_similarity: 0.5,
            evidence: [],
          },
        ],
        used_llm: true,
        privacy: null,
        updated_at: NOW,
      },
    });
  });
  await context.route('**/v1/facts', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: state.facts });
    if (state.failSaves) return route.fulfill({ status: 503, json: { detail: 'Try later.' } });
    const body = route.request().postDataJSON() as Partial<MockFact>;
    const fact = {
      question: null,
      requirement: null,
      job_posting_id: null,
      text: '',
      ...body,
      id: `fact${String(state.nextId++)}`,
      created_at: NOW,
      updated_at: NOW,
    };
    state.facts.unshift(fact);
    return route.fulfill({ status: 201, json: fact });
  });
  await context.route(/\/v1\/facts\/fact\d+$/, (route) => {
    const id = route.request().url().split('/').pop();
    const fact = state.facts.find((item) => item.id === id);
    if (!fact) return route.fulfill({ status: 404, json: { detail: 'Fact not found.' } });
    if (route.request().method() === 'DELETE') {
      state.facts = state.facts.filter((item) => item !== fact);
      return route.fulfill({ status: 204, body: '' });
    }
    Object.assign(fact, route.request().postDataJSON());
    return route.fulfill({ json: fact });
  });
  await context.route('**/v1/facts/bullets', (route) => {
    const { fact_ids: ids } = route.request().postDataJSON() as { fact_ids: string[] };
    const bullet = { rationale: '', fact_ids: ids, strength };
    const flag = { kind: 'number', value: '40%', reason: 'Not in the source.', source: 'rule' };
    return route.fulfill({
      json: {
        bullets: [
          { ...bullet, text: GOOD, status: 'passed', flags: [] },
          { ...bullet, text: INVENTED, status: 'blocked', flags: [flag] },
        ],
        privacy: PRIVACY,
      },
    });
  });
  return state;
}

async function openCoach(page: Page) {
  await page.goto(`/app/resumes/${RESUME_ID}`);
  await page.getByRole('button', { name: 'Match Radar' }).first().click();
  const radar = page.getByRole('region', { name: 'Match Radar' });
  await radar.getByRole('button', { name: 'Run Match Radar' }).click();
  await expect(radar.getByTestId('match-radar-score')).toHaveText('0%');
  await radar.getByRole('button', { name: 'I have done this: Kubernetes' }).click();
  return { radar, coach: page.getByRole('dialog', { name: 'Gap Coach' }) };
}

test('missing requirement → questions → new bullet → Match Radar updates', async ({
  page,
  context,
}) => {
  const state = await installMocks(context);
  const { radar, coach } = await openCoach(page);

  await expect(coach.getByText('Question 1 of 3')).toBeVisible();
  const answer = coach.getByRole('textbox');
  await expect(answer).toBeFocused();
  await answer.fill('I moved 3 services to Kubernetes');
  await coach.getByRole('button', { name: 'Save and continue' }).click();
  await expect(coach.getByText('Question 2 of 3')).toBeVisible();
  expect(state.facts).toMatchObject([
    { text: 'I moved 3 services to Kubernetes', requirement: 'Kubernetes' },
  ]);
  await coach.getByRole('button', { name: 'Skip' }).click();
  await coach.getByRole('button', { name: 'Skip' }).click();
  await expect(coach.getByRole('list', { name: 'Your facts' }).getByRole('listitem')).toHaveCount(
    1,
  );

  await coach.getByRole('button', { name: 'Write bullets' }).click();
  const bullets = coach.getByRole('list', { name: 'Suggested bullets' });
  const blocked = bullets.getByRole('listitem').filter({ hasText: 'Blocked by Truth Guard' });
  await expect(blocked.first()).toContainText('40%: Not in the source.');
  await expect(blocked.getByRole('button')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);

  await bullets.getByRole('button', { name: 'Add to resume' }).click();
  await expect(bullets.getByRole('button', { name: 'Added' })).toBeVisible();
  await expect(coach.getByRole('button', { name: 'Re-run Match Radar' })).toBeInViewport({
    ratio: 1,
  });
  await coach.getByRole('button', { name: 'Re-run Match Radar' }).click();
  await expect(coach).toBeHidden();
  // The progress is at the top of the panel, so the focus has to move there.
  await expect(radar.getByRole('button', { name: 'Re-run Match', exact: true })).toBeFocused();
  await expect(radar.getByTestId('match-radar-score')).toHaveText('100%');

  // The bullet links to its source, and the page shows that fact.
  await expect(page.getByLabel('Role 1 bullet 2', { exact: true })).toHaveText(GOOD);
  await page.getByRole('link', { name: 'Role 1 bullet 2: open source fact' }).click();
  await expect(page.getByRole('heading', { name: 'Fact Bank', level: 1 })).toBeVisible();
  await expect(page.locator('#fact-fact1')).toBeFocused();
  await expect(
    page.getByRole('navigation').getByRole('link', { name: 'Fact Bank' }),
  ).toHaveAttribute('aria-current', 'page');
});

test('a bullet needs a role when the facts do not name one', async ({ page, context }) => {
  await installMocks(context, { secondRole: true });
  await page.setViewportSize({ width: 375, height: 740 });
  const { coach } = await openCoach(page);
  await coach.getByRole('textbox').fill('I moved 3 services to Kubernetes');
  await coach.getByRole('button', { name: 'Save and continue' }).click();
  await coach.getByRole('button', { name: 'Skip' }).click();
  await coach.getByRole('button', { name: 'Skip' }).click();
  await coach.getByRole('button', { name: 'Write bullets' }).click();
  await expect(coach.getByRole('heading', { name: 'Suggested bullets' })).toBeInViewport();

  await coach.getByRole('button', { name: 'Add to resume' }).click();
  await expect(coach.getByRole('alert')).toContainText('Choose the role or project');
  await expect(coach.getByLabel('Add to', { exact: true })).toBeFocused();
  await coach.getByLabel('Add to', { exact: true }).click();
  await page.getByRole('option', { name: 'Developer at Contoso' }).click();
  await coach.getByRole('button', { name: 'Add to resume' }).click();
  await expect(coach.getByText('Added to your resume.')).toBeInViewport();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Edit Outline' }).click();
  await expect(page.getByLabel('Role 2 bullet 1', { exact: true })).toHaveText(GOOD);
});

test('leaving halfway keeps the answers, and a failed save is not lost', async ({
  page,
  context,
}) => {
  const state = await installMocks(context);
  const { radar, coach } = await openCoach(page);
  const answer = coach.getByRole('textbox');
  await answer.fill('First answer');
  await coach.getByRole('button', { name: 'Save and continue' }).click();
  await expect(coach.getByText('Question 2 of 3')).toBeVisible();

  state.failSaves = true;
  await answer.fill('Second answer');
  await page.keyboard.press('Escape');
  await expect(coach.getByRole('alert')).toHaveText('Try later.');
  await expect(answer).toHaveValue('Second answer');
  await expect(coach.getByRole('button', { name: /Close without saving/ })).toBeVisible();

  // The answer on the open card is saved too.
  state.failSaves = false;
  await page.keyboard.press('Escape');
  await expect(coach).toBeHidden();
  await expect(radar.getByRole('button', { name: /^I have done this/ })).toBeFocused();
  expect(state.facts.map((fact) => fact.text)).toEqual(['Second answer', 'First answer']);

  await radar.getByRole('button', { name: 'I have done this: Kubernetes' }).click();
  await expect(answer).toHaveValue('First answer');
  await coach.getByRole('button', { name: 'Save and continue' }).click();
  await expect(answer).toHaveValue('Second answer');
  expect(state.facts).toHaveLength(2);

  // A cleared answer is kept when going back, and deleted only by the button that says so.
  await answer.fill('');
  await coach.getByRole('button', { name: 'Back' }).click();
  await expect(answer).toHaveValue('First answer');
  await coach.getByRole('button', { name: 'Save and continue' }).click();
  await expect(answer).toHaveValue('Second answer');
  await answer.fill('');
  await expect(coach.getByText('Your saved answer is still in your fact bank.')).toBeVisible();
  await coach.getByRole('button', { name: 'Delete answer and continue' }).click();
  await expect(coach.getByText('Question 3 of 3')).toBeVisible();
  expect(state.facts.map((fact) => fact.text)).toEqual(['First answer']);
  await coach.getByRole('button', { name: 'Back' }).click();
  await expect(answer).toHaveValue('');
  await expect(coach.getByRole('button', { name: 'Skip' })).toBeVisible();
});

test('facts can be added, edited and deleted', async ({ page, context }) => {
  await installMocks(context);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/app/facts');
  await expect(page.getByText('No facts yet')).toBeVisible();
  await page.getByLabel('Add a fact').fill('I ran on-call for a year');
  await page.getByRole('button', { name: 'Add fact' }).click();
  const list = page.getByRole('group', { name: 'Your facts' });
  await expect(list.getByText('I ran on-call for a year')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await list.getByRole('button', { name: /^Edit fact/ }).click();
  await list.getByLabel('Edit fact').fill('I ran on-call for two years');
  await list.getByRole('button', { name: 'Save' }).click();
  await expect(list.getByText('I ran on-call for two years')).toBeVisible();
  await expect(list.getByRole('button', { name: /^Edit fact/ })).toBeFocused();

  await list.getByRole('button', { name: /^Delete fact/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete fact' }).click();
  await expect(page.getByText('No facts yet')).toBeVisible();

  await page.goto('about:blank');
  await page.goto('/app/facts#fact-gone');
  await expect(page.getByText('The fact behind that bullet was deleted.')).toBeVisible();
});

test('interview prep writes questions, drafts from facts, and tracks practice', async ({
  page,
  context,
}) => {
  await installMocks(context);
  const base = {
    answer: null as Record<string, string> | null,
    fact_ids: [] as string[],
    answer_outdated: false,
    rating: null as string | null,
    practice_count: 0,
    practiced_at: null,
  };
  const questions = [
    { ...base, id: 'q1', requirement: 'Kubernetes', question: 'When did you use Kubernetes?' },
    { ...base, id: 'q2', requirement: 'AWS', question: 'When did you use AWS?' },
  ];
  let written = false;
  await context.route(`**/v1/jobs/${JOB_ID}/interview`, (route) => {
    written ||= route.request().method() === 'POST';
    return route.fulfill({
      json: {
        job_posting_id: JOB_ID,
        job_title: 'SRE',
        job_company: 'Contoso',
        questions: written ? questions : [],
        requirements_without_questions: written ? 0 : 2,
      },
    });
  });
  const answer = { situation: '', task: '', action: 'I moved 3 services.', result: '' };
  await context.route('**/v1/interview-questions/*/draft', (route) => {
    const question = questions.find((q) => route.request().url().includes(`/${q.id}/`));
    const good = question?.id === 'q1';
    if (question && good) Object.assign(question, { answer, fact_ids: ['fact1'] });
    const flag = { kind: 'number', value: '40%', reason: 'Not in the source.', source: 'rule' };
    return route.fulfill({
      json: {
        question,
        status: good ? 'passed' : 'blocked',
        draft: good ? answer : { ...answer, result: 'Costs fell by 40%.' },
        flags: good ? [] : [flag],
        privacy: PRIVACY,
      },
    });
  });
  await context.route('**/v1/interview-questions/*', (route) => {
    questions.splice(
      questions.findIndex((q) => route.request().url().endsWith(q.id)),
      1,
    );
    return route.fulfill({ status: 204, body: '' });
  });
  await context.route('**/v1/interview-questions/*/rating', (route) => {
    const question = questions.find((q) => route.request().url().includes(`/${q.id}/`));
    Object.assign(question ?? {}, route.request().postDataJSON());
    return route.fulfill({ json: question });
  });

  await page.goto(`/app/jobs/${JOB_ID}/interview`);
  await page.getByRole('button', { name: 'Write questions' }).click();
  await page.getByRole('button', { name: 'Draft answer: When did you use Kubernetes?' }).click();
  await expect(page.getByText('I moved 3 services.')).toBeVisible();
  await expect(page.getByText('Not in your facts yet.', { exact: false })).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Source fact 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Draft answer: When did you use AWS?' }).click();
  await expect(page.getByText('This draft was not saved.')).toBeVisible();
  await expect(page.getByText('40%: Not in the source.')).toBeVisible();
  const list = await new AxeBuilder({ page }).analyze();
  expect(list.violations).toEqual([]);

  await page.getByRole('button', { name: 'Practise' }).click();
  const cards = page.getByRole('region', { name: 'Flashcards' });
  await expect(cards.getByRole('heading', { name: 'When did you use Kubernetes?' })).toBeFocused();
  await expect(cards.getByText('I moved 3 services.')).toBeHidden();
  await cards.getByRole('button', { name: 'Show answer' }).click();
  await expect(cards.getByText('I moved 3 services.')).toBeVisible();
  const card = await new AxeBuilder({ page }).analyze();
  expect(card.violations).toEqual([]);
  await cards.getByRole('button', { name: 'Got it' }).click();
  await expect(cards.getByText('Card 2 of 2')).toBeVisible();
  await cards.getByRole('button', { name: 'Show answer' }).click();
  await cards.getByRole('button', { name: 'Again' }).click();
  await expect(cards.getByRole('heading', { name: 'You got 1 of 2' })).toBeVisible();
  await cards.getByRole('button', { name: 'Back to questions' }).click();
  await expect(page.getByTestId('practice-progress')).toHaveText('1 of 2 questions known');

  const remove = page.getByRole('button', { name: 'Delete question: When did you use AWS?' });
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(remove).toBeFocused();
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete question' }).click();
  await expect(page.getByTestId('practice-progress')).toHaveText('1 of 1 questions known');
  await expect(page.getByRole('heading', { name: 'Interview Prep' })).toBeFocused();
});
