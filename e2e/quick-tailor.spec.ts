import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('/app/tailor renders stepper, dropzone, JD counter, and passes axe', async ({ page }) => {
  await page.goto('/app/tailor');
  await expect(page.getByRole('heading', { name: 'Quick Tailor' })).toBeVisible();
  await expect(page.getByText('0 / 15,000 characters')).toBeVisible();
  for (const stepLabel of ['Uploading', 'Reading', 'Tailoring', 'Done']) {
    await expect(page.getByText(stepLabel, { exact: true })).toBeVisible();
  }
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test('failed job shows the failed step and keeps Retry after a retry error', async ({ page }) => {
  const id = '00000000-0000-0000-0000-000000000004';
  const failed = {
    id,
    status: 'failed',
    stage: 'tailoring',
    progress: 60,
    error_message: 'AI tailoring timed out. Please retry.',
    tailored_preview: null,
    outputs: [],
    gaps: [],
    redactions: null,
    run_after: null,
  };
  await page.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock-jwt' } }));
  let streams = 0;
  await page.route('**/v1/tailor/jobs/*/events', (route) => {
    streams += 1;
    // The first stream ends early, as it does when a connection drops.
    const job = streams === 1 ? { ...failed, status: 'processing', error_message: null } : failed;
    return route.fulfill({
      contentType: 'text/event-stream',
      body: `event: progress\ndata: ${JSON.stringify(job)}\n\nevent: timeout\ndata: {"id":"${id}"}\n\n`,
    });
  });
  await page.route('**/v1/tailor/jobs/*/retry', (route) =>
    route.fulfill({
      status: 409,
      json: { detail: 'Your uploaded resume has expired. Please upload it again.' },
    }),
  );

  await page.goto(`/app/tailor?job=${id}`);
  await expect(page.getByText('Tailoring it to the job description')).toBeVisible();
  await expect(page.getByText('AI tailoring timed out. Please retry.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Your uploaded resume has expired')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeEnabled();
});

test('/app/tailor rejects wrong file type and completes upload, tailor, download, and retry', async ({
  page,
}) => {
  await page.route('**/api/auth/token', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ token: 'mock-jwt' }),
    });
  });

  await page.route('**/v1/uploads/presign', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        upload_id: '00000000-0000-0000-0000-000000000001',
        object_key: 'uploads/u1/00000000-0000-0000-0000-000000000001.pdf',
        upload_url: 'http://127.0.0.1:3000/mock-r2-put',
        expires_in: 900,
      }),
    });
  });

  await page.route('**/mock-r2-put', async (route) => {
    await route.fulfill({ status: 200, body: '' });
  });

  await page.route('**/v1/uploads/confirm', async (route) => {
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: '00000000-0000-0000-0000-000000000002',
        original_filename: 'resume.pdf',
        content_type: 'application/pdf',
        size_bytes: 15,
        purpose: 'upload',
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      }),
    });
  });

  await page.route('**/v1/tailor/jobs', async (route) => {
    await route.fulfill({
      status: 202,
      contentType: 'application/json',
      body: JSON.stringify({
        id: '00000000-0000-0000-0000-000000000003',
        status: 'queued',
        stage: 'reading',
        progress: 25,
        error_message: null,
        tailored_preview: null,
        outputs: [],
        gaps: [],
        redactions: null,
        run_after: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    });
  });

  await page.route('**/v1/tailor/jobs/*/events', async (route) => {
    const donePayload = {
      id: '00000000-0000-0000-0000-000000000003',
      status: 'done',
      stage: 'done',
      progress: 100,
      error_message: null,
      tailored_preview: 'TAILORED SUMMARY\nStaff Backend Engineer with FastAPI & Postgres.',
      outputs: [
        { format: 'pdf', filename: 'resume-tailored.pdf', download_url: '#pdf' },
        { format: 'docx', filename: 'resume-tailored.docx', download_url: '#docx' },
      ],
      gaps: ['Kubernetes'],
      redactions: { person: 1, email: 2 },
      run_after: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `event: progress\ndata: ${JSON.stringify(donePayload)}\n\n`,
    });
  });

  await page.goto('/app/tailor');

  // Wrong file extension is rejected inline
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('plain text'),
  });
  await expect(page.getByText('Unsupported file type')).toBeVisible();

  // Valid PDF uploads, tailors via SSE, and displays PDF + DOCX download buttons
  await fileInput.setInputFiles({
    name: 'resume.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nResume'),
  });
  await expect(page.getByText('Upload confirmed')).toBeVisible();

  await page
    .getByLabel('2. Target Job Description')
    .fill('Looking for a Staff Python Backend Engineer with FastAPI, Postgres, and Next.js.');
  await page.getByRole('button', { name: 'Tailor Resume' }).click();

  await expect(page.getByRole('heading', { name: 'Your Tailored Resume is Ready' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Download PDF' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Download DOCX' })).toBeVisible();

  await page.getByRole('button', { name: 'Tailor for Another Job' }).click();
  await expect(page.getByRole('button', { name: 'Tailor Resume' })).toBeEnabled();
  await expect(page).toHaveURL(/\/app\/tailor$/);
});

const JOB_ID = '00000000-0000-0000-0000-000000000005';

function jobStream(job: object): string {
  return `event: progress\ndata: ${JSON.stringify(job)}\n\n`;
}

test('Privacy Shield shows what was hidden, the text that was sent, and the gaps', async ({
  page,
}) => {
  const job = {
    id: JOB_ID,
    status: 'done',
    stage: 'done',
    progress: 100,
    error_message: null,
    tailored_preview: 'Jane Doe',
    outputs: [],
    gaps: ['Kubernetes'],
    redactions: { person: 1, email: 2 },
    run_after: null,
  };
  await page.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock-jwt' } }));
  await page.route('**/v1/ai/usage', (route) => route.fulfill({ status: 503, json: {} }));
  await page.route('**/v1/tailor/jobs/*/events', (route) =>
    route.fulfill({ contentType: 'text/event-stream', body: jobStream(job) }),
  );
  let attempts = 0;
  await page.route('**/v1/tailor/jobs/*/privacy', (route) => {
    attempts += 1;
    return attempts === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: {
            redactions: job.redactions,
            provider: 'gemini',
            model: 'gemini-test',
            sent_text: '[PERSON_1] | [EMAIL_1]\nPython engineer',
          },
        });
  });

  await page.goto(`/app/tailor?job=${JOB_ID}`);
  await expect(page.getByRole('heading', { name: 'Not found in your resume' })).toBeVisible();
  await expect(page.getByText('Kubernetes')).toBeVisible();

  const badge = page.getByRole('button', { name: 'Privacy Shield: 3 details hidden' });
  await badge.click();
  await expect(page.getByText('The text could not be loaded')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(badge).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Privacy Shield' });
  await expect(dialog.getByText('2 email addresses')).toBeVisible();
  await expect(dialog.getByRole('region', { name: 'Text sent to the AI' })).toContainText(
    '[PERSON_1] | [EMAIL_1]',
  );

  const checkAxe = async () => {
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  };
  await checkAxe();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await checkAxe();
  await page.getByRole('button', { name: /Switch to dark theme/i }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.waitForTimeout(350);
  await checkAxe();
});

test('daily limit blocks new runs, and a waiting job says why', async ({ page }) => {
  const resetsAt = new Date(Date.now() + 3 * 3600_000).toISOString();
  let used = 9;
  let job: object = {
    id: JOB_ID,
    status: 'queued',
    stage: 'waiting',
    progress: 60,
    error_message: null,
    tailored_preview: null,
    outputs: [],
    gaps: [],
    redactions: null,
    run_after: new Date(Date.now() + 60_000).toISOString(),
  };
  await page.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock-jwt' } }));
  await page.route('**/v1/ai/usage', (route) =>
    route.fulfill({ json: { limit: 10, used, remaining: 10 - used, resets_at: resetsAt } }),
  );
  await page.route('**/v1/tailor/jobs/*/events', (route) => {
    const body = jobStream(job);
    job = {
      ...job,
      status: 'failed',
      run_after: null,
      error_message: 'All AI providers are busy.',
    };
    used = 10;
    return route.fulfill({ contentType: 'text/event-stream', body });
  });

  await page.goto(`/app/tailor?job=${JOB_ID}`);
  await expect(page.getByText(/1 of 10 AI runs left today. Resets at \d/)).toBeVisible();
  await expect(page.getByText(/stays in the queue and tries again at \d/)).toBeVisible();

  await expect(page.getByText(/used all 10 AI runs for today. New runs start at \d/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Tailor Resume' })).toBeDisabled();
});
