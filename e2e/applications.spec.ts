import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Locator, type Page, test } from '@playwright/test';

type Row = Record<string, unknown> & { id: string; status: string; revision: number };

const DAY = 24 * 3600_000;
const JOBS = [
  { id: 'job-1', title: 'SRE', company: 'Fabrikam' },
  { id: 'job-2', title: 'Backend Engineer', company: 'Contoso' },
  { id: 'job-3', title: 'Data Engineer', company: 'Northwind' },
];

function application(id: string, title: string, values: Record<string, unknown> = {}): Row {
  return {
    id,
    status: 'saved',
    job_posting_id: 'job-1',
    job_title: title,
    job_company: 'Fabrikam',
    job_location: 'Remote',
    job_url: 'https://jobs.test/sre',
    applied_at: null,
    responded_at: null,
    follow_up_on: null,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    revision: 1,
    created_at: '2026-06-01T10:00:00Z',
    updated_at: '2026-06-01T10:00:00Z',
    resume: null,
    letter: { text: 'Dear team,\nHello', source: 'current' },
    contacts: [],
    notes: [],
    ...values,
  };
}

/** A small tracker that keeps dates and revisions like the API does. */
async function installMocks(context: BrowserContext, rows: Row[] = []) {
  const state = {
    rows,
    patches: [] as Record<string, unknown>[],
    failNext: null as { status: number; detail: string } | null,
    nextId: 1,
  };
  const now = (): string => new Date().toISOString();
  await context.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  await context.route('**/v1/notifications/preferences', (route) =>
    route.fulfill({
      json: { time_zone: 'Asia/Karachi', follow_up_email: true, follow_up_in_app: true },
    }),
  );
  await context.route('**/v1/jobs', (route) => route.fulfill({ json: JOBS }));
  await context.route('**/v1/resumes', (route) =>
    route.fulfill({ json: [{ id: 'cv', title: 'CV for Fabrikam' }] }),
  );
  await context.route('**/v1/resumes/cv/versions', (route) =>
    route.fulfill({
      json: [2, 1].map((version) => ({
        id: `cv-v${String(version)}`,
        version,
        title: 'CV for Fabrikam',
        created_at: '2026-06-01T10:00:00Z',
      })),
    }),
  );
  await context.route('**/v1/applications**', async (route) => {
    const request = route.request();
    const [id, child] = new URL(request.url()).pathname.split('/').slice(3);
    const method = request.method();
    const body = (method === 'GET' ? {} : (request.postDataJSON() ?? {})) as Record<
      string,
      unknown
    >;
    if (state.failNext && method !== 'GET') {
      const { status, detail } = state.failNext;
      state.failNext = null;
      return route.fulfill({ status, json: { detail } });
    }
    if (id === 'stats') {
      const applied = state.rows.filter((row) => row.applied_at);
      const responded = applied.filter((row) => row.responded_at);
      return route.fulfill({
        json: {
          applied: applied.length,
          responded: responded.length,
          response_rate: applied.length ? responded.length / applied.length : null,
          weeks: Array.from({ length: 12 }, (_, week) => ({
            week_start: new Date(Date.UTC(2026, 2, 2) + week * 7 * DAY).toISOString().slice(0, 10),
            applied: week === 11 ? applied.length : 0,
            responded: week === 11 ? responded.length : 0,
          })),
        },
      });
    }
    if (id === 'contacts' || id === 'notes') {
      for (const row of state.rows) {
        const list = row[id] as Row[];
        const entry = list.find((item) => item.id === child);
        if (!entry) continue;
        if (method === 'PUT') return route.fulfill({ json: Object.assign(entry, body) });
        row[id] = list.filter((item) => item !== entry);
        return route.fulfill({ status: 204, body: '' });
      }
      return route.fulfill({ status: 404, json: { detail: 'Not found.' } });
    }
    if (!id) {
      if (method === 'GET') return route.fulfill({ json: state.rows });
      const job = JOBS.find((item) => item.id === body.job_posting_id);
      const applied = body.status === 'saved' ? null : now();
      const row = application(`new-${String(state.nextId++)}`, job?.title ?? '', {
        job_posting_id: job?.id,
        job_company: job?.company,
        status: body.status,
        applied_at: applied,
        updated_at: now(),
      });
      state.rows = [row, ...state.rows];
      return route.fulfill({ status: 201, json: row });
    }
    const row = state.rows.find((item) => item.id === id);
    if (!row) return route.fulfill({ status: 404, json: { detail: 'Application not found.' } });
    if (child) {
      const entry = {
        id: `${child}-${String(state.nextId++)}`,
        created_at: now(),
        updated_at: now(),
        ...body,
      };
      (row[child] as unknown[]).push(entry);
      return route.fulfill({ status: 201, json: entry });
    }
    if (method === 'DELETE') {
      state.rows = state.rows.filter((item) => item !== row);
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'PATCH') {
      state.patches.push(body);
      if (body.revision !== row.revision) {
        return route.fulfill({
          status: 409,
          json: {
            detail: 'This application was changed somewhere else. Reload it and try again.',
          },
        });
      }
      Object.assign(row, body, { revision: row.revision + 1, updated_at: now() });
      if (body.applied_at === null) Object.assign(row, { responded_at: null });
      if (['applied', 'interview', 'offer'].includes(row.status)) row.applied_at ??= now();
      if (['interview', 'offer', 'rejected'].includes(row.status) && row.applied_at) {
        row.responded_at ??= now();
      }
    }
    return route.fulfill({ json: row });
  });
  return state;
}

function column(page: Page, name: string): Locator {
  return page.getByRole('region', { name: new RegExp(`^${name}`) });
}

function card(scope: Page | Locator, title: string): Locator {
  return scope.getByRole('article', { name: title });
}

async function expectAccessible(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function chooseStatus(page: Page, scope: Locator, label: string, status: string) {
  await scope.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: status, exact: true }).click();
}

test('an application is created, moved, edited and deleted on the board', async ({
  page,
  context,
}) => {
  const state = await installMocks(context);
  await page.goto('/app/applications');
  await expect(page.getByText('No applications yet')).toBeVisible();

  await page.getByRole('button', { name: 'Add application' }).click();
  const create = page.getByRole('dialog', { name: 'Add an application' });
  const submit = create.getByRole('button', { name: 'Add application' });
  await expect(submit).toBeDisabled();
  await create.getByLabel('Search saved jobs').fill('fabri');
  await expect(create.getByRole('radio')).toHaveCount(1);
  await create.getByRole('radio', { name: /SRE/ }).check();
  await expectAccessible(page);
  await submit.click();
  await expect(create).toBeHidden();
  await expect(card(column(page, 'Saved'), 'SRE')).toBeVisible();

  await card(page, 'SRE').getByRole('button', { name: 'Move SRE to another column' }).click();
  await page.getByRole('menuitem', { name: 'Applied' }).click();
  await expect(card(column(page, 'Applied'), 'SRE')).toBeVisible();
  await expect(page.getByText('Moved SRE to Applied.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Drag SRE' })).toBeFocused();
  await expect(page.getByText('0%')).toBeVisible();

  await page.getByRole('button', { name: 'SRE', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'SRE' });
  await expect(page).toHaveURL(/open=new-1/);
  const day = new Date(Date.now() + 2 * DAY).toLocaleDateString('en-CA');
  await drawer.getByLabel('Follow up on').fill(day);
  await drawer.getByLabel('Salary from').fill('60000');
  await drawer.getByLabel('Salary to').fill('50000');
  await drawer.getByLabel('Currency').fill('eur');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByRole('alert')).toContainText('lowest salary');
  await drawer.getByLabel('Salary to').fill('70000');
  await drawer.getByRole('combobox', { name: 'Resume', exact: true }).click();
  await page.getByRole('option', { name: 'CV for Fabrikam' }).click();
  await expect(drawer.getByRole('combobox', { name: 'Resume version' })).toContainText('Version 2');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByText('Changes saved.')).toBeVisible();
  expect(state.patches.at(-1)).toEqual({
    revision: 2,
    follow_up_on: day,
    salary_min: 60000,
    salary_max: 70000,
    salary_currency: 'EUR',
    resume_version_id: 'cv-v2',
  });

  await drawer.getByRole('button', { name: 'Add contact' }).click();
  await drawer.getByLabel('Name').fill('Jo Doe');
  await drawer.getByLabel('Link').fill('javascript:alert(1)');
  await drawer.getByRole('button', { name: 'Save contact' }).click();
  await expect(drawer.getByRole('alert')).toContainText('http');
  await drawer.getByLabel('Link').fill('https://example.com/jo');
  await drawer.getByRole('button', { name: 'Save contact' }).click();
  await expect(drawer.getByRole('link', { name: 'https://example.com/jo' })).toBeVisible();
  await drawer.getByLabel('New note').fill('Call back 🙂\nمرحبا');
  await drawer.getByRole('button', { name: 'Add note' }).click();
  await expect(drawer.getByText('Call back 🙂')).toBeVisible();
  await expect(drawer.getByRole('region', { name: 'Cover letter text' })).toContainText('Dear');
  await expectAccessible(page);
  await drawer.getByRole('button', { name: 'Delete note' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete note' }).last().click();
  await expect(drawer.getByText('Call back 🙂')).toBeHidden();

  await drawer.getByRole('button', { name: 'Delete application' }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete this application?' });
  await confirm.getByRole('button', { name: 'Delete application' }).click();
  await expect(page.getByText('No applications yet')).toBeVisible();
  await expect(page).not.toHaveURL(/open=/);
});

test('cards move with the mouse and with the keyboard', async ({ page, context }) => {
  const state = await installMocks(context, [application('a', 'SRE'), application('b', 'QA')]);
  await page.goto('/app/applications');
  const from = await card(page, 'SRE').boundingBox();
  const to = await column(page, 'Interview').boundingBox();
  if (!from || !to) throw new Error('The board is not visible.');
  await page.mouse.move(from.x + 20, from.y + from.height - 8);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + from.height, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 8 });
  await page.mouse.up();
  await expect(card(column(page, 'Interview'), 'SRE')).toBeVisible();
  // It opens the details only when it was not dragged.
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const handle = page.getByRole('button', { name: 'Drag QA' });
  const pickUp = async (status: string): Promise<void> => {
    // A card is locked while its last move is being saved.
    await expect(handle).toBeEnabled();
    await page.keyboard.press('Space');
    await expect(page.getByText(`QA is over ${status}.`)).toBeAttached();
    // dnd-kit starts to listen for the arrow keys in a timer, just after the announcement.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
  };
  await handle.focus();
  await pickUp('Saved');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('QA is over Applied.')).toBeAttached();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('QA is over Interview.')).toBeAttached();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('QA is over Applied.')).toBeAttached();
  await page.keyboard.press('Space');
  await expect(card(column(page, 'Applied'), 'QA')).toBeVisible();
  await expect(handle).toBeFocused();

  await pickUp('Applied');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('QA is over Interview.')).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(card(column(page, 'Applied'), 'QA')).toBeVisible();
  expect(state.patches.map((patch) => patch.status)).toEqual(['interview', 'applied']);
});

test('moving the mouse in the move menu does not drag the card', async ({ page, context }) => {
  const state = await installMocks(context, [application('a', 'SRE')]);
  await page.goto('/app/applications');
  await card(page, 'SRE').getByRole('button', { name: 'Move SRE to another column' }).click();
  const box = await page.getByRole('menuitem', { name: 'Offer' }).boundingBox();
  if (!box) throw new Error('The menu is not visible.');
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + box.height / 2, { steps: 4 });
  await expect(page.getByText('Picked up SRE.')).toHaveCount(0);
  await page.mouse.up();
  await expect(card(column(page, 'Offer'), 'SRE')).toBeVisible();
  // The card moves before the request is sent.
  await expect.poll(() => state.patches.map((patch) => patch.status)).toEqual(['offer']);
});

test('notes and contacts keep the changes that are not saved yet', async ({ page, context }) => {
  const state = await installMocks(context, [application('a', 'SRE')]);
  await page.goto('/app/applications?open=a');
  const drawer = page.getByRole('dialog', { name: 'SRE' });
  await drawer.getByLabel('Salary from').fill('60000');
  await drawer.getByLabel('New note').fill('Call back');
  await drawer.getByRole('button', { name: 'Add note' }).click();
  await expect(drawer.getByText('Call back')).toBeVisible();
  await drawer.getByRole('button', { name: 'Add contact' }).click();
  await drawer.getByLabel('Name').fill('Jo Doe');
  await drawer.getByRole('button', { name: 'Save contact' }).click();
  await expect(drawer.getByText('Jo Doe')).toBeVisible();
  await expect(drawer.getByLabel('Salary from')).toHaveValue('60000');

  await page.keyboard.press('Escape');
  const discard = page.getByRole('dialog', { name: 'Discard your changes?' });
  await discard.getByRole('button', { name: 'Cancel' }).click();
  await expect(discard).toBeHidden();
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByText('Changes saved.')).toBeVisible();
  expect(state.patches).toEqual([{ revision: 1, salary_min: 60000 }]);
});

test('the list sorts, filters, edits and deletes', async ({ page, context }) => {
  await installMocks(context, [
    application('a', 'SRE', { applied_at: '2026-06-02T10:00:00Z', status: 'applied' }),
    application('b', 'QA', {
      job_company: 'Contoso',
      applied_at: '2026-06-05T10:00:00Z',
      status: 'offer',
      responded_at: '2026-06-06T10:00:00Z',
      follow_up_on: '2026-06-10',
      salary_min: 90000,
      salary_currency: 'USD',
      salary_period: 'year',
    }),
    application('c', 'Analyst', { updated_at: '2026-06-09T10:00:00Z' }),
  ]);
  await page.goto('/app/applications');
  await page.getByRole('tab', { name: 'List' }).click();
  await expect(page).toHaveURL(/view=list/);
  await page.reload();
  const table = page.getByRole('table').last();
  const titles = table.locator('tbody th button');
  await expect(titles).toHaveText(['Analyst', 'SRE', 'QA']);
  await table.getByRole('button', { name: 'Applied' }).click();
  await expect(titles).toHaveText(['QA', 'SRE', 'Analyst']);
  await expect(table.getByRole('columnheader', { name: 'Applied' })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await table.getByRole('button', { name: 'Applied' }).click();
  await expect(titles).toHaveText(['SRE', 'QA', 'Analyst']);
  await expect(page.getByText('50%')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('combobox', { name: 'Filter by follow-up' }).click();
  await page.getByRole('option', { name: 'Follow-up due' }).click();
  await expect(titles).toHaveText(['QA']);
  await page.getByLabel('Search applications').fill('nothing');
  await expect(page.getByText('No applications match your filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('combobox', { name: 'Filter by status' }).click();
  await page.getByRole('option', { name: 'Applied' }).click();
  await expect(titles).toHaveText(['SRE']);

  await chooseStatus(page, table, 'Status of SRE', 'Interview');
  await expect(page.getByText('Moved SRE to Interview.')).toBeVisible();
  await expect(page.getByText('No applications match your filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();

  await table.getByRole('button', { name: 'QA', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'QA' });
  await drawer.getByLabel('Salary to').fill('95000');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByText('Changes saved.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(table.getByText(/USD 90.000 – 95.000 per year/)).toBeVisible();

  await table.getByRole('button', { name: 'Delete Analyst' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(titles).toHaveCount(3);
  await table.getByRole('button', { name: 'Delete Analyst' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete application' }).click();
  await expect(titles).toHaveCount(2);
  await page.getByRole('tab', { name: 'Board' }).click();
  await expect(card(page, 'Analyst')).toHaveCount(0);
  await expect(card(column(page, 'Interview'), 'SRE')).toBeVisible();
});

test('failed and conflicting changes are undone and explained', async ({ page, context }) => {
  const state = await installMocks(context, [application('a', 'SRE')]);
  await page.goto('/app/applications');
  const move = async (status: string): Promise<void> => {
    await page.getByRole('button', { name: 'Move SRE to another column' }).click();
    await page.getByRole('menuitem', { name: status }).click();
  };
  await expect(card(page, 'SRE')).toBeVisible();
  state.failNext = { status: 500, detail: 'Server error.' };
  await move('Offer');
  await expect(page.getByRole('alert').filter({ hasText: 'Could not move SRE' })).toBeVisible();
  await expect(card(column(page, 'Saved'), 'SRE')).toBeVisible();

  // Another tab moved it first.
  Object.assign(state.rows[0] ?? {}, { status: 'rejected', revision: 5 });
  await move('Offer');
  await expect(page.getByRole('alert').filter({ hasText: 'changed somewhere else' })).toBeVisible();
  await expect(card(column(page, 'Rejected'), 'SRE')).toBeVisible();
  await move('Applied');
  await expect(card(column(page, 'Applied'), 'SRE')).toBeVisible();
});

test('clearing the applied date undoes a mistaken move', async ({ page, context }) => {
  const state = await installMocks(context, [
    application('a', 'SRE', {
      status: 'interview',
      applied_at: '2026-06-02T10:00:00Z',
      responded_at: '2026-06-03T10:00:00Z',
    }),
  ]);
  await page.goto('/app/applications?open=a');
  const drawer = page.getByRole('dialog', { name: 'SRE' });
  await chooseStatus(page, drawer, 'Status', 'Saved');
  await drawer.getByLabel('Applied on').fill('');
  await expect(drawer.getByText(/also clears the response date/)).toBeVisible();
  await page.keyboard.press('Escape');
  const discard = page.getByRole('dialog', { name: 'Discard your changes?' });
  await discard.getByRole('button', { name: 'Cancel' }).click();
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByText('Changes saved.')).toBeVisible();
  expect(state.patches).toEqual([{ revision: 1, status: 'saved', applied_at: null }]);
  await expect(drawer.getByLabel('Response on')).toHaveValue('');
});

test('loading errors can be retried, and an unknown link says so', async ({ page, context }) => {
  await installMocks(context, [application('a', 'SRE')]);
  let fail = true;
  await context.route('**/v1/applications', (route) =>
    fail ? route.fulfill({ status: 500, json: {} }) : route.fallback(),
  );
  await page.goto('/app/applications?open=gone');
  await expect(page.getByText('This application does not exist.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(card(page, 'SRE')).toBeVisible();
});

test('the tracker works on a small dark screen with long text', async ({ page, context }) => {
  const long = 'Donaudampfschifffahrtsgesellschaftskapitän '.repeat(4).trim();
  await installMocks(context, [
    application('a', long, { follow_up_on: '2026-06-01', salary_min: 1, salary_max: 1000000000 }),
    application('b', 'مهندس برمجيات', { status: 'offer' }),
  ]);
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of [
    '/app/applications',
    '/app/applications?view=list',
    '/app/applications?open=a',
  ]) {
    await page.goto(path);
    await expect(page.getByText('Applications sent', { exact: true })).toBeAttached();
    if (path.includes('open')) {
      await expect(page.getByRole('dialog').getByLabel('Follow up on')).toBeVisible();
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
    await expectAccessible(page);
  }
});
