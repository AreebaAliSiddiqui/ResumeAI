import { createHmac } from 'node:crypto';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Full account lifecycle against a running stack. Needs PostgreSQL, the API, the worker,
 * S3-compatible storage, and Mailpit; set E2E_MAILPIT_URL to its address to enable it.
 */
const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? '';
const RATE_LIMIT_WINDOW_MS = 10_500;

test.skip(!MAILPIT_URL, 'E2E_MAILPIT_URL is not set');
test.describe.configure({ mode: 'serial', timeout: 240_000 });

interface MailSummary {
  ID: string;
  Subject: string;
}

async function findMail(request: APIRequestContext, to: string, subject: string) {
  let link = '';
  let mailSubject = '';
  await expect(async () => {
    const list = (await (
      await request.get(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
    ).json()) as { messages: MailSummary[] };
    const mail = list.messages.find((item) => item.Subject.includes(subject));
    expect(mail).toBeTruthy();
    mailSubject = mail?.Subject ?? '';
    const detail = (await (
      await request.get(`${MAILPIT_URL}/api/v1/message/${mail?.ID ?? ''}`)
    ).json()) as { HTML: string };
    link = /<a[^>]*href="([^"]+)"/.exec(detail.HTML)?.[1]?.replaceAll('&amp;', '&') ?? '';
  }).toPass({ timeout: 30_000 });
  return { link, subject: mailSubject };
}

function totp(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = (digest.at(-1) ?? 0) & 0xf;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Clicks submit once Turnstile has produced a token, as a person would. */
async function submitProtected(page: Page, name: string) {
  await expect(page.locator('[name="cf-turnstile-response"]')).not.toHaveValue('');
  await page.getByRole('button', { name, exact: true }).click();
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/sign-in');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await submitProtected(page, 'Sign In');
}

async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Open user menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign Out' }).click();
  await page.waitForURL('**/sign-in');
}

async function openTab(page: Page, name: string) {
  await page.goto('/app/settings');
  await page.getByRole('tab', { name }).click();
}

test('sign up, verify, 2FA, reset, sessions, export and delete', async ({ page, browser }) => {
  const email = `flow-${String(Date.now())}@example.test`;
  const firstPassword = 'First-Password-1';
  const secondPassword = 'Second-Password-2';
  const thirdPassword = 'Third-Password-3';

  await test.step('sign up and reject sign-in before verification', async () => {
    await page.goto('/sign-up');
    await page.getByLabel('Full Name').fill('Flow Tester');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(firstPassword);
    await submitProtected(page, 'Create Account');
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();

    await signIn(page, email, firstPassword);
    await page.waitForURL('**/verify-email?*');
  });

  await test.step('verify with the emailed code, and reject a wrong one', async () => {
    const code = (await findMail(page.request, email, 'verification code')).subject.slice(0, 6);
    await page.getByLabel('Digit 1 of 6').click();
    await page.keyboard.type(code === '000000' ? '111111' : '000000');
    await page.getByRole('button', { name: 'Verify Email' }).click();
    await expect(page.getByText(/code is incorrect/)).toBeVisible();
    await page.getByLabel('Digit 1 of 6').click();
    await page.keyboard.type(code);
    await page.getByRole('button', { name: 'Verify Email' }).click();
    await page.waitForURL('**/app');
  });

  await test.step('update the profile', async () => {
    await page.goto('/app/settings');
    await expect(page.getByLabel('Full Name')).toHaveValue('Flow Tester');
    await page.getByLabel('Full Name').fill('Renamed Tester');
    await page.getByRole('button', { name: 'Save Profile' }).click();
    await expect(page.getByText('Profile updated.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Full Name')).toHaveValue('Renamed Tester');
  });

  await test.step('every settings tab passes axe', async () => {
    for (const tab of await page.getByRole('tab').all()) {
      await tab.click();
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations).toEqual([]);
    }
  });

  let secret = '';
  let backupCode = '';
  await test.step('enable 2FA and save every backup code', async () => {
    await openTab(page, '2FA');
    await page.getByRole('button', { name: 'Set up 2FA' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Confirm your password/).fill('wrong-password');
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByLabel(/Confirm your password/).fill(firstPassword);
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await expect(dialog.getByAltText('TOTP QR code')).toBeVisible();
    secret = (await dialog.locator('code').innerText()).trim();
    await dialog.getByLabel('Digit 1 of 6').click();
    await page.keyboard.type(totp(secret));
    await dialog.getByRole('button', { name: 'Verify & Enable' }).click();
    const codes = dialog.getByRole('list', { name: 'Backup codes' }).getByRole('listitem');
    await expect(codes).toHaveCount(10);
    backupCode = await codes.first().innerText();
    await dialog.getByRole('button', { name: /saved my codes/ }).click();
    await expect(page.getByText('Enabled', { exact: true })).toBeVisible();
  });

  await test.step('sign in with TOTP, then with a backup code', async () => {
    await signOut(page);
    await signIn(page, email, firstPassword);
    await page.waitForURL('**/two-factor');
    await page.waitForTimeout(RATE_LIMIT_WINDOW_MS);
    await page.getByLabel('Digit 1 of 6').click();
    await page.keyboard.type(totp(secret));
    await page.getByRole('button', { name: 'Verify' }).click();
    await page.waitForURL('**/app');

    await signOut(page);
    await signIn(page, email, firstPassword);
    await page.waitForURL('**/two-factor');
    await page.getByRole('button', { name: 'Use a backup code' }).click();
    await page.getByLabel('Backup code').fill(backupCode);
    await page.getByRole('button', { name: 'Verify' }).click();
    await page.waitForURL('**/app');
  });

  await test.step('turn 2FA off', async () => {
    await page.waitForTimeout(RATE_LIMIT_WINDOW_MS);
    await openTab(page, '2FA');
    await page.getByRole('button', { name: 'Manage 2FA' }).click();
    await page.getByLabel('Current password').fill(firstPassword);
    await page.getByRole('button', { name: 'Turn off 2FA' }).click();
    await expect(page.getByText('Disabled', { exact: true })).toBeVisible();
  });

  await test.step('revoking a session signs that device out', async () => {
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await signIn(otherPage, email, firstPassword);
    await otherPage.waitForURL('**/app');
    await openTab(page, 'Active Sessions');
    await expect(page.getByRole('button', { name: 'Current' })).toBeDisabled();
    await page.getByRole('button', { name: 'Revoke' }).click();
    await expect(page.getByRole('button', { name: 'Revoke' })).toHaveCount(0);
    await otherPage.goto('/app/settings');
    await expect(otherPage).toHaveURL(/\/sign-in$/);
    await other.close();
  });

  await test.step('change the password', async () => {
    await openTab(page, 'Change Password');
    await page.getByLabel('Current Password').fill(firstPassword);
    await page.getByLabel('New Password').fill(secondPassword);
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(page.getByText(/Password updated/)).toBeVisible();
  });

  await test.step('reset the password; the link works once', async () => {
    await signOut(page);
    await page.goto('/forgot-password');
    await page.getByLabel('Email address').fill(email);
    await submitProtected(page, 'Send Reset Link');
    await expect(page.getByText(/reset link is on the way/)).toBeVisible();
    const { link } = await findMail(page.request, email, 'Reset');
    await page.goto(link);
    await page.getByLabel('New password').fill(thirdPassword);
    await page.getByLabel('Confirm password').fill(thirdPassword);
    await page.getByRole('button', { name: 'Reset Password' }).click();
    await expect(page.getByText(/Your password was updated/)).toBeVisible();
    await page.goto(link);
    await expect(page.getByRole('heading', { name: 'Reset link expired' })).toBeVisible();
  });

  await test.step('magic link signs in once', async () => {
    await page.goto('/sign-in');
    await page.getByRole('tab', { name: 'Magic Link' }).click();
    await page.getByLabel('Email address').fill(email);
    await submitProtected(page, 'Send Magic Link');
    await expect(page.getByText(/Magic link sent/)).toBeVisible();
    const { link } = await findMail(page.request, email, 'magic');
    await page.goto(link);
    await expect(page).toHaveURL(/\/app$/);
    await signOut(page);
    await page.goto(link);
    await expect(page.getByText(/expired or was already used/)).toBeVisible();
    await signIn(page, email, thirdPassword);
    await page.waitForURL('**/app');
  });

  await test.step('export arrives as a downloadable ZIP', async () => {
    await openTab(page, 'Export My Data');
    await page.getByRole('button', { name: 'Request Data Export ZIP' }).click();
    await expect(page.getByText(/Export started/)).toBeVisible();
    const download = await page.request.get((await findMail(page.request, email, 'export')).link);
    expect(download.status()).toBe(200);
    expect((await download.body()).subarray(0, 2).toString()).toBe('PK');
  });

  await test.step('delete the account', async () => {
    await page.goto('/app/settings');
    await page.getByRole('button', { name: 'Delete Account' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Delete Account' })).toBeDisabled();
    await dialog.getByPlaceholder('DELETE').fill('DELETE');
    await dialog.getByRole('button', { name: 'Delete Account' }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await findMail(page.request, email, 'deleted');
    await signIn(page, email, thirdPassword);
    await expect(page.getByRole('alert').filter({ hasText: /invalid/i })).toBeVisible();
  });
});
