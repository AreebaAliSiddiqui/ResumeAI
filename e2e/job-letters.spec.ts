import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const JOB_ID = '00000000-0000-0000-0000-0000000000f1';
const LETTERS = `**/v1/jobs/${JOB_ID}/letters`;
const PRIVACY = { redactions: {}, provider: 'test', model: 'static', sent_text: 'x' };
const FLAG = { kind: 'number', value: '40%', reason: 'Not in your resume.', source: 'rule' };
const PAGE_HTML =
  '<!doctype html><html lang="en"><head><title>Letter</title></head><body><main><p>Page</p></main></body></html>';

interface MockLetter {
  id: string;
  kind: string;
  subject: string;
  body: string;
  status: string;
  flags: (typeof FLAG)[];
  [key: string]: unknown;
}

/** A small server whose Truth Guard blocks every text with "40%". */
async function installMocks(context: BrowserContext) {
  const state = { letters: [] as MockLetter[], written: [] as Record<string, string>[] };
  const drafts: Record<string, { subject: string; body: string }> = {
    cover_letter: {
      subject: '',
      body: 'Dear Hiring Manager,\nI cut costs by 40%.\nSincerely,\nAmelia',
    },
    linkedin: { subject: '', body: 'Hi, I moved 3 services. Could we talk?' },
    email: { subject: 'SRE role', body: 'Hello,\n\nI moved 3 services.\n\nBest regards,\nAmelia' },
  };
  const check = (letter: MockLetter): void => {
    const bad = letter.body.includes('40%');
    Object.assign(letter, { status: bad ? 'blocked' : 'passed', flags: bad ? [FLAG] : [] });
  };
  await context.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  await context.route('**/v1/ai/usage', (route) =>
    route.fulfill({
      json: { limit: 10, used: 1, remaining: 9, resets_at: '2026-12-30T00:00:00Z' },
    }),
  );
  await context.route(LETTERS, (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, string>;
      state.written.push(body);
      const kind = body.kind ?? '';
      const letter = {
        ...body,
        ...drafts[kind],
        id: kind,
        kind,
        character_limit: kind === 'linkedin' ? 300 : kind === 'email' ? 1200 : null,
        updated_at: '2026-12-29T00:00:00Z',
      } as unknown as MockLetter;
      check(letter);
      state.letters = [...state.letters.filter((item) => item.kind !== kind), letter];
      return route.fulfill({ json: { letter, privacy: PRIVACY } });
    }
    return route.fulfill({
      json: {
        job_posting_id: JOB_ID,
        job_title: 'SRE',
        job_company: 'Fabrikam',
        letters: state.letters,
        resumes: [
          { id: 'tailored', title: 'CV for Fabrikam', tailored: true },
          { id: 'base', title: 'Backend CV', tailored: false },
        ],
        subject_limit: 100,
      },
    });
  });
  await context.route('**/v1/letters/**', (route) => {
    const [id, action] = new URL(route.request().url()).pathname.split('/').slice(3);
    const letter = state.letters.find((item) => item.id === id);
    if (!letter) return route.fulfill({ status: 404, json: { detail: 'Letter not found.' } });
    if (action === 'preview') {
      const size = { page_width_mm: 210, page_height_mm: 297, margin_mm: 16 };
      return route.fulfill({ json: { pages: { 'clean-classic': PAGE_HTML }, ...size } });
    }
    if (action === 'exports') {
      const { format } = route.request().postDataJSON() as { format: string };
      const filename = `Cover letter - SRE.${format}`;
      return route.fulfill({
        json: { id: 'x', status: 'done', filename, download_url: 'https://files.test/letter' },
      });
    }
    if (action === 'check') {
      check(letter);
    } else if (route.request().method() === 'DELETE') {
      state.letters = state.letters.filter((item) => item !== letter);
      return route.fulfill({ status: 204, body: '' });
    } else {
      Object.assign(letter, route.request().postDataJSON(), { status: 'unverified', flags: [] });
    }
    return route.fulfill({ json: letter });
  });
  await context.route('https://files.test/**', (route) =>
    route.fulfill({
      body: 'file',
      headers: { 'Content-Disposition': 'attachment; filename="letter"' },
    }),
  );
  return state;
}

async function expectAccessible(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

test('a cover letter is written, corrected, and only then exported', async ({ page, context }) => {
  const state = await installMocks(context);
  await page.goto(`/app/jobs/${JOB_ID}/letters`);
  await expect(page.getByRole('combobox', { name: 'Based on resume' })).toHaveText(
    /CV for Fabrikam/,
  );
  await page.getByRole('combobox', { name: 'Tone' }).click();
  await page.getByRole('option', { name: 'Friendly' }).click();
  await page.getByRole('combobox', { name: 'Length' }).click();
  await page.getByRole('option', { name: /Short/ }).click();
  await page.getByRole('button', { name: 'Write cover letter' }).click();
  await expect(page.getByRole('heading', { name: 'Your cover letter' })).toBeFocused();
  expect(state.written).toEqual([
    {
      kind: 'cover_letter',
      resume_id: 'tailored',
      tone: 'friendly',
      length: 'short',
      language: 'en',
    },
  ]);

  // The seeded fabrication is flagged, and nothing can be exported.
  await expect(page.getByText('Blocked by Truth Guard')).toBeVisible();
  await expect(page.getByText('40%: Not in your resume.')).toBeVisible();
  const pdf = page.getByRole('button', { name: 'PDF' });
  await expect(pdf).toBeDisabled();
  await expect(page.getByRole('button', { name: 'DOCX' })).toBeDisabled();
  await expectAccessible(page);

  const editor = page.getByRole('textbox', { name: 'Cover letter' });
  await editor.getByText('I cut costs by 40%.').click({ clickCount: 3 });
  await page.keyboard.type('I moved ');
  await page.getByRole('button', { name: 'Bold Cover letter' }).click();
  await expect(editor).toBeFocused();
  await page.keyboard.type('3 services');
  await expect(page.getByText('Edited, not checked')).toBeVisible();
  // An edit survives a look at another tab.
  await page.getByRole('tab', { name: 'LinkedIn' }).click();
  await expect(editor).toBeHidden();
  await page.getByRole('tab', { name: 'Cover letter' }).click();
  await page.getByRole('button', { name: 'Save and check' }).click();
  await expect(page.getByText('Passed Truth Guard')).toBeVisible();
  expect(state.letters[0]?.body).toBe(
    'Dear Hiring Manager,\nI moved <strong>3 services</strong>\nSincerely,\nAmelia',
  );
  await expect(page.getByTitle('Cover letter preview')).toBeVisible();

  for (const format of ['PDF', 'DOCX']) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: format }).click();
    await download;
    await expect(
      page.getByText(`Cover letter - SRE.${format.toLowerCase()} is ready.`),
    ).toBeVisible();
  }

  // Any further edit needs a new check.
  await editor.press('End');
  await page.keyboard.type('!');
  await expect(pdf).toBeDisabled();
});

test('messages count characters, stop at the limit and can be copied', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const state = await installMocks(context);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`/app/jobs/${JOB_ID}/letters`);
  await page.getByRole('tab', { name: 'LinkedIn' }).click();
  await page.getByRole('button', { name: 'Write LinkedIn note' }).click();
  const message = page.getByLabel('Message');
  await expect(message).toHaveValue('Hi, I moved 3 services. Could we talk?');
  await expect(page.getByText('38 of 300 characters')).toBeVisible();
  const readClipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole('button', { name: 'Copy message' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await readClipboard()).toBe('Hi, I moved 3 services. Could we talk?');

  await message.fill('x'.repeat(302));
  await expect(page.getByText('302 of 300 characters. Remove 2 to continue.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy message' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save and check' })).toBeDisabled();
  await message.fill('I cut costs by 40%');
  await page.getByRole('button', { name: 'Save and check' }).click();
  await expect(page.getByText('Blocked by Truth Guard')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy message' })).toBeDisabled();

  await page.getByRole('tab', { name: 'Email' }).click();
  await page.getByRole('button', { name: 'Write email' }).click();
  await expect(page.getByLabel('Subject')).toHaveValue('SRE role');
  await expect(page.getByText('8 of 100 characters')).toBeVisible();
  await page.getByRole('button', { name: 'Copy subject' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await readClipboard()).toBe('SRE role');
  await expectAccessible(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  // Writing again and deleting both ask first.
  await page.getByRole('button', { name: 'Write again' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Write again' })).toBeFocused();
  expect(state.written).toHaveLength(2);
  await page.getByRole('button', { name: 'Delete email' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: 'Write email' })).toBeFocused();
  expect(state.letters.map((item) => item.kind)).toEqual(['linkedin']);
});
