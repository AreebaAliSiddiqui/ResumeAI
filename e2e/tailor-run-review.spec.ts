import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const RUN_ID = '00000000-0000-0000-0000-000000000111';
const RESUME_ID = '00000000-0000-0000-0000-000000000222';
const JOB_ID = '00000000-0000-0000-0000-000000000333';
const SAVED_RESUME_ID = '00000000-0000-0000-0000-000000000444';

function buildRun() {
  return {
    id: RUN_ID,
    resume_id: RESUME_ID,
    job_posting_id: JOB_ID,
    tone: 'balanced',
    length: 'same',
    status: 'completed',
    source_resume_version: 1,
    revision: 2,
    saved_resume_id: null as string | null,
    resume_snapshot: {
      basics: { name: 'Alice', summary: 'Backend engineer building Python APIs.' },
      work: [
        {
          id: 'w1',
          name: 'Acme',
          position: 'Software Engineer',
          highlights: [
            { id: 'b1', text: 'Cut checkout latency by 35% using Redis caching.' },
            { id: 'b2', text: 'Maintained REST APIs in Python and PostgreSQL.' },
          ],
        },
      ],
    },
    proposals: [
      {
        target_id: 'b1',
        section: 'work',
        entry_id: 'w1',
        entry_label: 'Acme — Software Engineer',
        source_ids: ['b1'],
        original_text: 'Cut checkout latency by 35% using Redis caching.',
        proposed_text: 'Cut checkout latency by 35% using Redis caching and Kubernetes.',
        edited_text: null,
        rationale: 'Highlight infrastructure.',
        decision: 'pending',
        rules_ran: true,
        flags: [
          {
            kind: 'tech',
            value: 'Kubernetes',
            reason: "Technical entity 'Kubernetes' is not supported by the cited source bullets.",
            source: 'rule',
            confirmed: false,
          },
        ],
        semantic_status: 'passed',
        semantic_error: null,
      },
      {
        target_id: 'b2',
        section: 'work',
        entry_id: 'w1',
        entry_label: 'Acme — Software Engineer',
        source_ids: ['b2'],
        original_text: 'Maintained REST APIs in Python and PostgreSQL.',
        proposed_text: 'Maintained REST APIs in Python and Postgres.',
        edited_text: null,
        rationale: 'Use alias.',
        decision: 'pending',
        rules_ran: true,
        flags: [],
        semantic_status: 'unverified',
        semantic_error: 'timeout',
      },
    ],
    counts: {
      total: 2,
      pending: 2,
      accepted: 0,
      edited: 0,
      rejected: 0,
      flagged_unconfirmed: 1,
      unverified: 1,
    },
    error_message: null,
    provider: 'test',
    model: 'test-1',
    privacy_report: {},
    created_at: '2026-12-29T12:00:00Z',
    updated_at: '2026-12-29T12:00:00Z',
    can_undo: false,
  };
}

function recomputeCounts(run: ReturnType<typeof buildRun>) {
  let pending = 0;
  let accepted = 0;
  let edited = 0;
  let rejected = 0;
  let flagged_unconfirmed = 0;
  let unverified = 0;
  for (const p of run.proposals) {
    if (p.decision === 'pending') pending += 1;
    else if (p.decision === 'accepted') accepted += 1;
    else if (p.decision === 'edited') edited += 1;
    else if (p.decision === 'rejected') rejected += 1;
    if (p.decision !== 'rejected') {
      if (p.semantic_status === 'unverified' || !p.rules_ran) unverified += 1;
      if (p.flags.some((f) => !f.confirmed)) flagged_unconfirmed += 1;
    }
  }
  run.counts = {
    total: run.proposals.length,
    pending,
    accepted,
    edited,
    rejected,
    flagged_unconfirmed,
    unverified,
  };
}

test('tailor run diff review: source chip, resolve flags, save, export link, and axe', async ({
  page,
}) => {
  const run = buildRun();

  await page.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock-jwt' } }));
  await page.route(`**/v1/tailor/runs/${RUN_ID}`, (route) => route.fulfill({ json: run }));

  await page.route(`**/v1/tailor/runs/${RUN_ID}/decisions`, async (route) => {
    const body = route.request().postDataJSON() as {
      revision: number;
      action: string;
      target_id?: string;
    };
    run.revision += 1;
    run.can_undo = true;
    if (body.action === 'accept_all') {
      for (const p of run.proposals) {
        if (p.decision === 'pending') p.decision = 'accepted';
      }
    } else if (body.action === 'confirm_flags') {
      const target = run.proposals.find((p) => p.target_id === body.target_id);
      if (target) {
        for (const f of target.flags) f.confirmed = true;
      }
    }
    recomputeCounts(run);
    await route.fulfill({ json: run });
  });

  await page.route(`**/v1/tailor/runs/${RUN_ID}/semantic-check`, async (route) => {
    const body = route.request().postDataJSON() as { revision: number; target_id: string };
    const target = run.proposals.find((p) => p.target_id === body.target_id);
    if (target) {
      target.semantic_status = 'passed';
      target.semantic_error = null;
    }
    run.revision += 1;
    recomputeCounts(run);
    await route.fulfill({ json: run });
  });

  await page.route(`**/v1/tailor/runs/${RUN_ID}/save`, async (route) => {
    run.saved_resume_id = SAVED_RESUME_ID;
    run.revision += 1;
    await route.fulfill({
      json: {
        run_id: RUN_ID,
        saved_resume_id: SAVED_RESUME_ID,
        title: 'Main Resume — Backend Engineer',
        version: 1,
        already_saved: false,
      },
    });
  });

  await page.goto(`/app/tailor/runs/${RUN_ID}`);
  const region = page.getByRole('region', { name: 'Tailor run review', exact: true });
  await expect(
    region.getByRole('heading', { name: 'Tailor diff review', exact: true }),
  ).toBeVisible();
  await expect(region.getByTestId('save-counts')).toHaveText(
    'Pending: 2 · Flagged: 1 · Unverified: 1',
  );

  const saveBtn = region.getByRole('button', { name: 'Save tailored resume', exact: true });
  await expect(saveBtn).toBeDisabled();

  // Source chip preview works on tap/click.
  const b1Card = region.getByTestId('proposal-b1');
  await b1Card.getByRole('button', { name: 'Original bullet', exact: true }).click();
  await expect(b1Card.getByRole('tooltip')).toContainText('Cut checkout latency by 35%');

  // Accept all accepts pending proposals but never clears flags.
  await region.getByRole('button', { name: 'Accept all', exact: true }).click();
  await expect(region.getByTestId('save-counts')).toHaveText(
    'Pending: 0 · Flagged: 1 · Unverified: 1',
  );
  await expect(saveBtn).toBeDisabled();

  // Confirm flag on b1.
  await b1Card.getByRole('button', { name: 'Confirm flag', exact: true }).click();
  await expect(b1Card.getByText('Verified', { exact: true })).toBeVisible();
  await expect(saveBtn).toBeDisabled();

  // Retry semantic check on unverified b2.
  const b2Card = region.getByTestId('proposal-b2');
  await b2Card.getByRole('button', { name: 'Retry check', exact: true }).click();
  await expect(b2Card.getByText('Verified', { exact: true })).toBeVisible();
  await expect(region.getByTestId('save-counts')).toHaveText(
    'Pending: 0 · Flagged: 0 · Unverified: 0',
  );
  await expect(saveBtn).toBeEnabled();

  // Light mode axe check.
  const lightAxe = await new AxeBuilder({ page })
    .include('[aria-label="Tailor run review"]')
    .analyze();
  expect(lightAxe.violations).toEqual([]);

  // Save and verify export link.
  await saveBtn.click();
  await expect(
    region.getByRole('link', { name: 'Open & export resume', exact: true }),
  ).toHaveAttribute('href', `/app/resumes/${SAVED_RESUME_ID}`);

  // Mobile 360px viewport usability check.
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(
    region.getByRole('heading', { name: 'Tailor diff review', exact: true }),
  ).toBeVisible();
});
