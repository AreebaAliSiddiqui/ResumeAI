import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const MASTER = { id: 'master', title: 'Master resume', version: 3, parent_id: null };
const BRANCH = {
  id: 'fabrikam',
  title: 'Master resume — SRE at Fabrikam with an unusually long title that has to wrap',
  version: 1,
  parent_id: 'master',
  parent_version: 2,
  tailored_for: 'SRE',
};
const NESTED = { id: 'nested', title: 'Nested', version: 1, parent_id: 'fabrikam' };
const BEFORE = 'Cut latency by 35%.';
const AFTER = 'Cut p95 latency by 35% with Redis.';

function line(values: Record<string, unknown>) {
  return {
    label: '',
    bullet_id: null,
    status: 'unchanged',
    before: null,
    after: null,
    segments: [],
    promotion: null,
    ...values,
  };
}

async function installMocks(context: BrowserContext, nodes: object[] = [MASTER, BRANCH, NESTED]) {
  const state = {
    nodes: nodes.map((node) => ({
      updated_at: '2026-06-01T10:00:00Z',
      parent_version: null,
      tailored_for: null,
      ...node,
    })) as Record<string, unknown>[],
    promotions: [] as unknown[],
    comparisons: [] as string[],
    links: [] as Record<string, unknown>[],
    created: [] as Record<string, unknown>[],
    promotionStatus: 200,
    treeStatus: 200,
    promoted: false,
  };
  await context.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  await context.route('**/v1/version-tree', (route) =>
    state.treeStatus === 200
      ? route.fulfill({ json: state.nodes })
      : route.fulfill({ status: state.treeStatus, json: { detail: 'The database is away.' } }),
  );
  await context.route('**/v1/resumes/*/versions', (route) => {
    const id = new URL(route.request().url()).pathname.split('/')[3];
    const latest = Number(state.nodes.find((node) => node.id === id)?.version);
    return route.fulfill({
      json: Array.from({ length: latest }, (_, index) => ({
        id: `${String(id)}-${String(latest - index)}`,
        version: latest - index,
        title: id,
        created_at: '2026-06-01T10:00:00Z',
      })),
    });
  });
  await context.route('**/v1/version-tree/compare?*', (route) => {
    const query = new URL(route.request().url()).searchParams;
    const side = (name: string) => ({
      resume_id: query.get(`${name}_id`),
      title: query.get(`${name}_id`),
      version: Number(query.get(`${name}_version`)),
      created_at: '2026-06-01T10:00:00Z',
    });
    const [base, target] = [side('base'), side('target')];
    state.comparisons.push(
      `${String(base.resume_id)}@${String(base.version)} ${String(target.resume_id)}@${String(target.version)}`,
    );
    const same = state.promoted;
    const isBranch = target.resume_id !== 'master';
    const bullet = line({
      bullet_id: 'b1',
      status: same ? 'unchanged' : 'changed',
      before: same ? AFTER : BEFORE,
      after: AFTER,
      segments: same
        ? [{ op: 'equal', text: AFTER }]
        : [
            { op: 'equal', text: 'Cut ' },
            { op: 'insert', text: 'p95 ' },
            { op: 'equal', text: 'latency by ' },
            { op: 'delete', text: '35%.' },
            { op: 'insert', text: '35% with Redis.' },
          ],
      promotion: !isBranch
        ? null
        : same
          ? { state: 'same', master_text: null }
          : { state: 'replace', master_text: BEFORE },
    });
    return route.fulfill({
      json: {
        base,
        target,
        master: isBranch
          ? { ...side('base'), resume_id: 'master', title: 'Master resume', version: 3 }
          : null,
        change_count: same ? 0 : 1,
        sections: [
          {
            key: 'work',
            title: 'Experience',
            change_count: same ? 0 : 1,
            reordered: false,
            entries: [
              {
                title: 'Engineer, Acme',
                status: same ? 'unchanged' : 'changed',
                reordered: false,
                lines: [
                  line({
                    label: 'Company',
                    before: 'Acme',
                    after: 'Acme',
                    segments: [{ op: 'equal', text: 'Acme' }],
                  }),
                  bullet,
                ],
              },
            ],
          },
        ],
      },
    });
  });
  await context.route('**/v1/version-tree/promotions', (route) => {
    state.promotions.push(route.request().postDataJSON());
    const master = state.nodes[0] ?? {};
    if (state.promotionStatus === 409) {
      master.version = 4;
      return route.fulfill({ status: 409, json: { detail: 'Version conflict' } });
    }
    state.promoted = true;
    master.version = 4;
    return route.fulfill({
      json: { master: { resume_id: 'master', title: 'Master resume', version: 4 } },
    });
  });
  await context.route('**/v1/resumes/*/share-links', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: state.links });
    const body = route.request().postDataJSON() as Record<string, unknown>;
    state.created.push(body);
    const link = {
      id: `link-${String(state.created.length)}`,
      resume_id: 'master',
      slug: 'aZ09_-aZ09_-aZ09_-aZ09',
      has_password: body.password !== null,
      allow_indexing: body.allow_indexing,
      expires_at: body.expires_at,
      is_expired: false,
      view_count: 0,
      last_viewed_at: null,
      created_at: '2026-06-01T10:00:00Z',
    };
    state.links = [link, ...state.links];
    return route.fulfill({ status: 201, json: link });
  });
  await context.route('**/v1/share-links/*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1);
    state.links = state.links.filter((link) => link.id !== id);
    return route.fulfill({ status: 204, body: '' });
  });
  return state;
}

async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
  expect(serious.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
}

test('shows branches under their master and opens a comparison', async ({ page, context }) => {
  const state = await installMocks(context);
  await page.goto('/app/resumes/tree');
  const branches = page.getByRole('list', { name: 'Tailored from Master resume' });
  await expect(branches.getByText('For SRE · from v2')).toBeVisible();
  await expect(
    branches.getByRole('list', { name: /^Tailored from Master resume — SRE/ }).getByText('Nested'),
  ).toBeVisible();
  await branches.getByRole('link', { name: /^Compare Master resume — SRE/ }).click();
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();
  expect(state.comparisons.at(-1)).toBe('master@3 fabrikam@1');
});

test('compares any two versions and keeps the choice in the address', async ({ page, context }) => {
  const state = await installMocks(context);
  await page.goto('/app/resumes/compare');
  await expect(page.locator('ins').first()).toHaveText('p95 ');
  await expect(page.locator('del')).toHaveText('35%.');
  await expect(page.getByText('Company')).toBeHidden();
  await page.getByLabel('Show unchanged text').check();
  await expect(page.getByText('Company')).toBeVisible();

  await page.getByRole('combobox', { name: 'From: version' }).click();
  await page.getByRole('option', { name: /^v1 / }).click();
  await expect.poll(() => state.comparisons.at(-1)).toBe('master@1 fabrikam@1');
  await page.getByRole('button', { name: 'Swap the two versions' }).click();
  await expect.poll(() => state.comparisons.at(-1)).toBe('fabrikam@1 master@1');
  // A master has nothing to promote to.
  await expect(page.getByRole('button', { name: /^Promote/ })).toHaveCount(0);
  await page.reload();
  await expect.poll(() => state.comparisons.at(-1)).toBe('fabrikam@1 master@1');
});

test('promotes a bullet after showing what it replaces', async ({ page, context }) => {
  const state = await installMocks(context);
  await page.goto('/app/resumes/compare?target=fabrikam');
  await page.getByRole('button', { name: `Promote to master: ${AFTER}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Promote this bullet?' });
  await expect(dialog.getByText(BEFORE)).toBeVisible();
  await dialog.getByRole('button', { name: 'Promote' }).click();
  await expect(page.getByText('Promoted. Master resume is now at v4.')).toBeVisible();
  await expect(page.getByText('These versions are the same.')).toBeVisible();
  expect(state.promotions).toEqual([
    { resume_id: 'fabrikam', version: 1, bullet_id: 'b1', master_version: 3 },
  ]);
  expect(state.comparisons.at(-1)).toBe('master@4 fabrikam@1');
});

test('does not promote over a newer master', async ({ page, context }) => {
  const state = await installMocks(context);
  state.promotionStatus = 409;
  await page.goto('/app/resumes/compare?target=fabrikam');
  await page.getByRole('button', { name: /^Promote to master/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Promote' }).click();
  await expect(page.getByText('so nothing was promoted')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(state.comparisons.at(-1)).toBe('master@4 fabrikam@1');
});

test('creates, copies and revokes a share link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const state = await installMocks(context);
  await page.goto('/app/resumes/tree');
  await page.getByRole('button', { name: 'Share Master resume', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share Master resume' });
  await expect(dialog.getByText('This resume has no links yet')).toBeVisible();

  await dialog.getByLabel('Password (optional)').fill('short');
  await expect(dialog.getByRole('button', { name: 'Create link' })).toBeDisabled();
  await dialog.getByLabel('Password (optional)').fill('correct horse');
  await expect(dialog.getByRole('checkbox')).toBeDisabled();
  await dialog.getByRole('combobox', { name: 'Expiry' }).click();
  await page.getByRole('option', { name: 'Expires in 7 days' }).click();
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(dialog.getByText('Link created.')).toBeVisible();
  expect(state.created[0]).toMatchObject({ password: 'correct horse', allow_indexing: false });
  const days = (Date.parse(String(state.created[0]?.expires_at)) - Date.now()) / 86_400_000;
  expect(Math.round(days)).toBe(7);
  await expect(dialog.getByText('0 views')).toBeVisible();
  await expectAccessible(page);

  await dialog.getByRole('button', { name: 'Copy' }).click();
  await expect(dialog.getByText('Link copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /\/r\/aZ09_-aZ09_-aZ09_-aZ09$/,
  );
  await dialog.getByRole('button', { name: 'Revoke' }).click();
  await dialog.getByRole('button', { name: 'Revoke link' }).click();
  await expect(dialog.getByText('Link revoked.')).toBeVisible();
  expect(state.links).toEqual([]);
});

test('covers the empty, single and error states', async ({ page, context }) => {
  const state = await installMocks(context, []);
  await page.goto('/app/resumes/tree');
  await expect(page.getByText('No resumes yet')).toBeVisible();
  await page.goto('/app/resumes/compare');
  await expect(page.getByText('Nothing to compare yet')).toBeVisible();

  state.treeStatus = 500;
  await page.goto('/app/resumes/tree');
  await expect(page.getByText('The database is away.')).toBeVisible();
  state.treeStatus = 200;
  state.nodes = [{ ...MASTER, updated_at: '2026-06-01T10:00:00Z' }];
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Nothing is tailored yet.')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`fits a phone and is accessible in the ${colorScheme} theme`, async ({ page, context }) => {
    await installMocks(context);
    await page.emulateMedia({ colorScheme });
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ['tree', 'compare?target=fabrikam']) {
        await page.goto(`/app/resumes/${path}`);
        await expect(page.getByText(/^(For SRE|1 change$)/)).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        await expectAccessible(page);
        await page.screenshot({
          path: `test-results/visual-snapshots/${path.split('?')[0] ?? path}-${colorScheme}-${String(width)}.png`,
          fullPage: true,
        });
      }
    }
  });
}
