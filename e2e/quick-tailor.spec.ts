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
