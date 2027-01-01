import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const STATE = 's'.repeat(43);
const CHALLENGE = 'c'.repeat(43);
const CONNECT = `/extension/connect?state=${STATE}&challenge=${CHALLENGE}`;
const JOB_ID = '00000000-0000-0000-0000-0000000000f1';
const OLD_ID = '00000000-0000-0000-0000-00000000000a';
const NEW_ID = '00000000-0000-0000-0000-00000000000b';
const ARCHIVED_ID = '00000000-0000-0000-0000-00000000000c';

async function expectNoSeriousIssues(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
}

async function mockResumes(page: Page, resumes: object[]): Promise<void> {
  await page.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  await page.route('**/v1/resumes', (route) => route.fulfill({ json: resumes }));
  await page.route(`**/v1/jobs/${JOB_ID}`, (route) => route.fulfill({ json: { id: JOB_ID } }));
}

test('signing in for the extension keeps the way back on every page', async ({ page }) => {
  await page.goto(CONNECT);
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  const next = () => new URL(page.url()).searchParams.get('next');
  expect(next()).toBe(CONNECT);

  let callback: unknown;
  await page.route('**/api/auth/sign-in/magic-link', (route) => {
    callback = route.request().postDataJSON();
    return route.fulfill({ json: { status: true } });
  });
  await page.getByRole('tab', { name: 'Magic Link' }).click();
  await page.getByLabel('Email address').fill('ada@example.com');
  await page.getByRole('button', { name: 'Send Magic Link' }).click();
  await expect(page.getByText('Magic link sent!')).toBeVisible();
  expect(callback).toMatchObject({
    callbackURL: CONNECT,
    errorCallbackURL: `/sign-in?next=${encodeURIComponent(CONNECT)}`,
  });

  await page.route('**/api/auth/sign-in/email', (route) =>
    route.fulfill({ json: { twoFactorRedirect: true } }),
  );
  await page.getByRole('tab', { name: 'Email & Password' }).click();
  await page.getByLabel('Email address').fill('ada@example.com');
  await page.getByLabel('Password', { exact: true }).fill('correct horse');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page).toHaveURL(/\/two-factor\?next=/);
  expect(next()).toBe(CONNECT);
  await page.getByRole('link', { name: 'Back to Sign In' }).click();

  await page.getByRole('link', { name: 'Sign up' }).click();
  await expect(page).toHaveURL(/\/sign-up\?next=/);
  await page.route('**/api/auth/sign-up/email', (route) =>
    route.fulfill({ json: { token: null, user: { id: '1', email: 'ada@example.com' } } }),
  );
  await page.getByLabel('Full Name').fill('Ada');
  await page.getByLabel('Email address').fill('ada@example.com');
  await page.getByLabel('Password', { exact: true }).fill('correct horse');
  await page.getByRole('button', { name: 'Create Account' }).click();
  await expect(page).toHaveURL(/\/verify-email\?email=ada%40example\.com&next=/);
  expect(next()).toBe(CONNECT);
});

test('sign-in never returns to another site', async ({ page }) => {
  await page.route('**/api/auth/sign-in/email', (route) =>
    route.fulfill({ json: { redirect: false, token: 't', user: { id: '1' } } }),
  );
  await page.goto(`/sign-in?next=${encodeURIComponent('/.//evil.example')}`);
  await page.getByLabel('Email address').fill('ada@example.com');
  await page.getByLabel('Password', { exact: true }).fill('correct horse');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:3000\/app$/);
});

test('an incomplete connect link explains what to do', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const url of ['/extension/connect', `/extension/connect?state=x&challenge=${CHALLENGE}`]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'This link is not complete' })).toBeVisible();
  }
  await expectNoSeriousIssues(page);
});

test('a saved job opens Match Radar in the resume that was edited last', async ({ page }) => {
  await mockResumes(page, [
    { id: OLD_ID, is_archived: false, updated_at: '2026-12-01T00:00:00Z' },
    { id: NEW_ID, is_archived: false, updated_at: '2026-12-20T00:00:00Z' },
    { id: ARCHIVED_ID, is_archived: true, updated_at: '2026-12-30T00:00:00Z' },
  ]);
  await page.goto(`/app/jobs/${JOB_ID}/match`);
  await expect(page).toHaveURL(`/app/resumes/${NEW_ID}?job=${JOB_ID}`);
});

test('a job of another account is explained, not replaced by another job', async ({ page }) => {
  await mockResumes(page, [{ id: NEW_ID, is_archived: false, updated_at: '2026-12-20T00:00:00Z' }]);
  await page.route(`**/v1/jobs/${JOB_ID}`, (route) =>
    route.fulfill({ status: 404, json: { detail: 'Job posting not found.' } }),
  );
  await page.goto(`/app/jobs/${JOB_ID}/match`);
  await expect(page.getByText('This job is not in your library')).toBeVisible();
  await expect(page).toHaveURL(`/app/jobs/${JOB_ID}/match`);
  await expectNoSeriousIssues(page);
});

test('opening Match Radar without a resume, signed out, or offline', async ({ page }) => {
  await mockResumes(page, []);
  await page.goto(`/app/jobs/${JOB_ID}/match`);
  await expect(page.getByText('Your job is saved')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add a resume' })).toHaveAttribute(
    'href',
    '/app/resumes',
  );
  await expectNoSeriousIssues(page);

  await page.route('**/v1/resumes', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('Could not open Match Radar')).toBeVisible();
  await page.route('**/v1/resumes', (route) => route.fulfill({ json: [] }));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Your job is saved')).toBeVisible();

  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, json: {} }));
  await page.reload();
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign In' })).toHaveAttribute(
    'href',
    `/sign-in?next=${encodeURIComponent(`/app/jobs/${JOB_ID}/match`)}`,
  );
});
