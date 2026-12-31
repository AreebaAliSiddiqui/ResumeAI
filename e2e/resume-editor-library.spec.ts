import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const ID = '00000000-0000-0000-0000-00000000000a';
const URL = `/app/resumes/${ID}`;
const PAGE_HTML =
  '<!doctype html><html lang="en"><head><title>Page</title></head><body><main>Preview</main></body></html>';
const SECTIONS = 'basics,work,education,skills,projects,certificates,languages,volunteer'.split(
  ',',
);

interface Entry {
  id: string;
  [field: string]: unknown;
}
interface Content {
  basics: Record<string, unknown>;
  work: (Entry & { highlights: { id: string; text: string }[] })[];
  meta: { sectionOrder: string[] };
  [section: string]: unknown;
}
interface Resume {
  id: string;
  title: string;
  version: number;
  source_text: string | null;
  confidence: Record<string, number> | null;
  content: Content;
  [field: string]: unknown;
}

function makeContent(bullets: string[] = []): Content {
  const highlights = bullets.map((text, i) => ({ id: `bullet-uuid-${String(i)}`, text }));
  return {
    basics: { name: 'Ada', location: {}, profiles: [] },
    work: bullets.length > 0 ? [{ id: 'w1', name: 'Acme', position: 'Eng', highlights }] : [],
    education: [],
    skills: [],
    projects: [],
    certificates: [],
    languages: [],
    volunteer: [],
    meta: { schemaVersion: '1.0.0', locale: 'en', sectionOrder: SECTIONS } as Content['meta'],
  };
}

/** Keeps resumes in memory and rejects outdated versions, like the real API. */
class MockApi {
  readonly resumes = new Map<string, Resume>();
  readonly deleted = new Map<string, Resume>();
  saves = 0;
  delayMs = 0;
  failures: ('network' | number)[] = [];

  constructor(overrides: Partial<Resume> = {}) {
    this.add({ id: ID, title: 'Backend CV', version: 3, ...overrides });
  }

  add(fields: Partial<Resume> & { id: string; title: string }): Resume {
    const resume = {
      template_id: null,
      version: 1,
      source_type: 'blank',
      is_archived: false,
      source_text: null,
      confidence: null,
      content: makeContent(),
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      preview_html: PAGE_HTML,
      ...fields,
    };
    this.resumes.set(resume.id, resume);
    return resume;
  }

  get(id = ID): Resume {
    const resume = this.resumes.get(id);
    if (!resume) throw new Error(`No resume ${id}`);
    return resume;
  }

  async install(context: BrowserContext): Promise<this> {
    await context.route('**/api/auth/token', (route) =>
      route.fulfill({ json: { token: 'mock-jwt' } }),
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
    await context.route('**/v1/resumes', (route) => {
      if (route.request().method() === 'GET') {
        return route.fulfill({ json: [...this.resumes.values()] });
      }
      const { title } = route.request().postDataJSON() as { title: string };
      const id = `00000000-0000-0000-0000-0000000000b${String(this.resumes.size)}`;
      return route.fulfill({ status: 201, json: this.add({ id, title }) });
    });
    await context.route(/\/v1\/resumes\/[0-9a-f-]+(\/restore|\/duplicate)?$/, async (route) => {
      const [, id = '', action] =
        /resumes\/([0-9a-f-]+)(?:\/(\w+))?$/.exec(route.request().url()) ?? [];
      const method = route.request().method();
      if (action === 'restore') {
        const restored = this.deleted.get(id);
        if (!restored) return route.fulfill({ status: 404, json: {} });
        this.resumes.set(id, restored);
        return route.fulfill({ json: restored });
      }
      const current = this.get(id);
      if (action === 'duplicate') {
        const copy = { ...current, id: `${id.slice(0, -1)}c`, title: `${current.title} (Copy)` };
        return route.fulfill({ status: 201, json: this.add({ ...copy, version: 1 }) });
      }
      if (method === 'GET') return route.fulfill({ json: current });
      if (method === 'DELETE') {
        this.deleted.set(id, current);
        this.resumes.delete(id);
        return route.fulfill({ status: 204, body: '' });
      }
      const body = route.request().postDataJSON() as Partial<Resume>;
      if (method === 'PATCH') {
        const renamed = { ...current, ...body, version: current.version + 1 };
        return route.fulfill({ json: this.add(renamed) });
      }
      const failure = this.failures.shift();
      if (failure === 'network') return route.abort('connectionrefused');
      if (failure) return route.fulfill({ status: failure, json: { detail: 'Service busy.' } });
      if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
      const latest = this.get(id);
      if (body.version !== latest.version) {
        return route.fulfill({
          status: 409,
          json: {
            detail: 'Version conflict.',
            current_version: latest.version,
            expected_version: body.version,
            current_resume: latest,
          },
        });
      }
      this.saves += 1;
      const saved = {
        ...latest,
        title: body.title ?? latest.title,
        content: body.content ?? latest.content,
        confidence: body.confidence ?? latest.confidence,
        version: latest.version + 1,
      };
      return route.fulfill({ json: this.add(saved) });
    });
    return this;
  }
}

const status = (page: Page) => page.getByTestId('autosave-status');
const nameField = (page: Page) => page.getByLabel('Full Name');

async function expectNoAxeViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
}

test('edits every section type and keeps the result after a reload', async ({ page, context }) => {
  const api = await new MockApi().install(context);
  await page.goto('/app/resumes');
  await page.getByRole('button', { name: 'Start Blank' }).first().click();
  await page.waitForURL(/\/app\/resumes\/[0-9a-f-]+$/);

  await nameField(page).fill('Ada Lovelace');
  await page.getByLabel('Summary', { exact: true }).fill('Runs R&D');
  const fields: [button: string, label: string, value: string][] = [
    ['Add role', 'Work role 1', 'Staff Engineer'],
    ['Add education', 'Education degree 1', 'BSc Mathematics'],
    ['Add group', 'Skills in this group', 'TypeScript, Python'],
    ['Add project', 'Project name 1', 'Difference Engine'],
    ['Add certificate', 'Certificate name 1', 'AWS Architect'],
    ['Add language', 'Language 1', 'English'],
    ['Add volunteer', 'Volunteer role 1', 'Mentor'],
  ];
  for (const [button, label, value] of fields) {
    await page.getByRole('button', { name: button }).click();
    await page.getByLabel(label, { exact: true }).fill(value);
  }

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Volunteer role 1')).toHaveValue('');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.getByLabel('Volunteer role 1')).toHaveValue('Mentor');
  await expect(status(page)).toHaveText('Saved');
  await expectNoAxeViolations(page);

  await page.reload();
  await expect(nameField(page)).toHaveValue('Ada Lovelace');
  for (const [, label, value] of fields) {
    await expect(page.getByLabel(label, { exact: true })).toHaveValue(value);
  }
  expect([...api.resumes.values()].at(-1)?.content.basics.summary).toBe('Runs R&D');
});

test('saves offline edits after reconnecting', async ({ page, context }) => {
  const api = await new MockApi().install(context);
  await page.goto(URL);
  await expect(nameField(page)).toHaveValue('Ada');
  await context.setOffline(true);
  await nameField(page).fill('Ada Byron');
  await expect(status(page)).toContainText('Offline');
  await context.setOffline(false);
  await expect(status(page)).toHaveText('Saved');
  expect(api.get().content.basics.name).toBe('Ada Byron');
  await page.reload();
  await expect(nameField(page)).toHaveValue('Ada Byron');
});

test('saves edits that were made while an earlier save was running', async ({ page, context }) => {
  const api = await new MockApi().install(context);
  api.delayMs = 1_000;
  await page.goto(URL);
  const saving = page.waitForRequest((request) => request.method() === 'PUT');
  await nameField(page).fill('Ada One');
  await saving;
  await nameField(page).fill('Ada Two');
  await page.getByLabel('Resume title').fill('New title');
  await expect.poll(() => api.get().content.basics.name).toBe('Ada Two');
  await expect(status(page)).toHaveText('Saved');
  await expect(page.getByLabel('Resume title')).toHaveValue('New title');
  expect(api.get().title).toBe('New title');
});

test('saves an edit before opening the design page', async ({ page, context }) => {
  const api = await new MockApi().install(context);
  await page.goto(URL);
  await nameField(page).fill('Ada Quick');
  await page.getByRole('link', { name: 'Design & Export' }).click();
  await page.waitForURL(/\/design$/);
  expect(api.get().content.basics.name).toBe('Ada Quick');
  expect(api.saves).toBe(1);
});

test('saves an edit when leaving the editor straight away', async ({ page, context }) => {
  const api = await new MockApi().install(context);
  await page.goto(URL);
  await nameField(page).fill('Ada Leaving');
  await page.getByRole('link', { name: 'Back to Resumes' }).click();
  await expect.poll(() => api.get().content.basics.name).toBe('Ada Leaving');
});

for (const failure of ['network', 503] as const) {
  test(`retries after a failed save (${String(failure)})`, async ({ page, context }) => {
    const api = await new MockApi().install(context);
    api.failures = [failure];
    await page.goto(URL);
    await nameField(page).fill('Ada Retry');
    await expect(status(page)).toContainText(failure === 503 ? 'Save error' : 'Offline');
    await expect(status(page)).toHaveText('Saved', { timeout: 10_000 });
    expect(api.get().content.basics.name).toBe('Ada Retry');
  });
}

test('keeps an edit through a reload when the server refuses it', async ({ page, context }) => {
  const api = await new MockApi().install(context);
  api.failures = [422];
  await page.goto(URL);
  await nameField(page).fill('Ada Kept');
  await expect(status(page)).toHaveText('Save error');
  await page.reload();
  await expect(nameField(page)).toHaveValue('Ada Kept');
  await expect.poll(() => api.get().content.basics.name).toBe('Ada Kept');
});

for (const choice of ['Keep My Version', 'Reload Latest'] as const) {
  test(`offline edits against a newer server version: ${choice}`, async ({ page, context }) => {
    const api = await new MockApi().install(context);
    await page.goto(URL);
    await expect(nameField(page)).toHaveValue('Ada');
    await context.setOffline(true);
    await nameField(page).fill('Ada Mine');
    await expect(status(page)).toContainText('Offline');
    const content = makeContent();
    content.basics.name = 'Ada Theirs';
    api.add({ ...api.get(), version: 4, content });

    await context.setOffline(false);
    await expect(page.getByText('Version Conflict Detected')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Version Conflict Detected')).toBeVisible();
    await expect(nameField(page)).toHaveValue('Ada Mine');

    await page.getByRole('button', { name: choice }).click();
    const expected = choice === 'Keep My Version' ? 'Ada Mine' : 'Ada Theirs';
    await expect(nameField(page)).toHaveValue(expected);
    await expect(status(page)).toHaveText('Saved');
    await page.reload();
    await expect(nameField(page)).toHaveValue(expected);
    await expect(page.getByText('Version Conflict Detected')).toBeHidden();
  });
}

test('rich text keeps special characters and allows only bold, italic and links', async ({
  page,
  context,
}) => {
  const content = makeContent(['Uses List<String> daily', 'Plain']);
  const api = await new MockApi({ content }).install(context);
  await page.goto(URL);
  const first = page.getByLabel('Role 1 bullet 1', { exact: true });
  await expect(first).toHaveText('Uses List<String> daily');
  await first.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+u');
  await page.keyboard.type(' & more');
  await page.getByLabel('Role 1 bullet 2', { exact: true }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+b');
  await expect
    .poll(() => api.get().content.work[0]?.highlights.map((bullet) => bullet.text))
    .toEqual(['Uses List<String> daily & more', '<strong>Plain</strong>']);
});

test('reorders bullets and sections by keyboard, with their review highlights', async ({
  page,
  context,
}) => {
  const api = await new MockApi({
    content: makeContent(['alpha', 'beta']),
    confidence: { 'work.0.highlights.0': 0.4, 'work.0.highlights.1': 0.95 },
  }).install(context);
  await page.goto(URL);
  const order = () => api.get().content.work[0]?.highlights.map((bullet) => bullet.text);

  async function moveDown(handle: string, announcement: string): Promise<void> {
    await page.getByRole('button', { name: handle }).press('Space');
    await expect(page.getByText(/moved to position/)).toBeAttached();
    // The drag starts listening for keys just after it is announced.
    await expect(async () => {
      await page.keyboard.press('ArrowDown');
      await expect(page.getByText(announcement)).toBeAttached({ timeout: 1_000 });
    }).toPass();
    await page.keyboard.press('Space');
  }

  await moveDown('Reorder Role 1 bullet 1', 'Role 1 bullet 1 moved to position 2.');
  await expect.poll(order).toEqual(['beta', 'alpha']);
  expect(api.get().confidence).toEqual({
    'work.0.highlights.0': 0.95,
    'work.0.highlights.1': 0.4,
  });

  await page.getByRole('button', { name: 'Remove Role 1 bullet 2' }).click();
  await expect.poll(order).toEqual(['beta']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(order).toEqual(['beta', 'alpha']);
  expect(api.get().confidence?.['work.0.highlights.1']).toBe(0.4);

  await moveDown('Reorder Certifications section', 'Certifications moved to position 7.');
  await expect
    .poll(() => api.get().content.meta.sectionOrder.slice(5))
    .toEqual(['languages', 'certificates', 'volunteer']);
});

test('shows the source text of a new import next to its fields', async ({ page, context }) => {
  await new MockApi({ version: 1, source_type: 'pdf', source_text: 'ADA LOVELACE' }).install(
    context,
  );
  await page.addInitScript((key) => {
    const report = {
      redactions: { person: 1 },
      provider: 'p',
      model: 'm',
      sent_text: '[PERSON_1]',
    };
    sessionStorage.setItem(key, JSON.stringify(report));
  }, `import-privacy:${ID}`);
  await page.goto(URL);
  await expect(page.getByText('ADA LOVELACE')).toBeVisible();
  await expect(nameField(page)).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Privacy Shield: 1 detail hidden' }).click();
  await expect(page.getByRole('region', { name: 'Text sent to the AI' })).toHaveText('[PERSON_1]');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Show Preview' }).click();
  await expect(page.locator('iframe[title="Live resume preview"]')).toBeVisible();
  await expect(page.getByText('ADA LOVELACE')).toBeHidden();
});

function shareLink(id: string, isExpired: boolean): Record<string, unknown> {
  return {
    id,
    resume_id: ID,
    slug: `slug-${id}`,
    has_password: false,
    allow_indexing: false,
    expires_at: isExpired ? '2026-01-01T00:00:00Z' : null,
    is_expired: isExpired,
    view_count: 0,
    last_viewed_at: null,
    created_at: '2025-12-01T10:00:00Z',
  };
}

test('library searches, renames, duplicates, and restores a deleted resume', async ({
  page,
  context,
}) => {
  const api = await new MockApi().install(context);
  api.add({ id: ID.replace(/a$/, 'd'), title: 'Design CV' });
  await page.goto('/app/resumes');
  await expect(page.getByRole('link', { name: 'Design CV', exact: true })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByLabel('Search resumes').fill('backend');
  await expect(page.getByRole('link', { name: 'Design CV', exact: true })).toBeHidden();

  await page.getByRole('button', { name: 'Rename Backend CV' }).click();
  await page.getByLabel('New resume title').fill('Backend Lead');
  await page.getByRole('button', { name: 'Save Title' }).click();
  await page.getByRole('button', { name: 'Duplicate Backend Lead' }).click();
  await expect(page.getByRole('link', { name: 'Backend Lead (Copy)', exact: true })).toBeVisible();

  const card = page.getByRole('link', { name: 'Backend Lead', exact: true });
  await page.getByRole('button', { name: 'Delete Backend Lead', exact: true }).click();
  await expect(card).toBeHidden();
  await context.route('**/v1/resumes/*/share-links', (route) =>
    route.fulfill({ json: [shareLink('live', false), shareLink('over', true)] }),
  );
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card).toBeVisible();
  expect(api.get().version).toBe(4);

  // Its link is public again, so the owner is told and can revoke it.
  await expect(page.getByText('Its public link works again.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Manage links' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { level: 2 })).toContainText('Share');
});
