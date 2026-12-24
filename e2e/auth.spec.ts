import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const authRoutes = [
  { path: '/sign-up', heading: 'Sign Up' },
  { path: '/sign-in', heading: 'Welcome back' },
  { path: '/verify-email?email=test@example.com', heading: 'Check your email' },
  { path: '/forgot-password', heading: 'Reset your password' },
  { path: '/reset-password?token=demo', heading: 'Create new password' },
  { path: '/two-factor', heading: 'Two-Factor Authentication' },
];

for (const route of authRoutes) {
  test(`${route.path} renders cleanly and passes axe`, async ({ page }) => {
    await page.goto(route.path);
    await expect(page.getByRole('heading', { name: route.heading })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}

test('/sign-in switches between Email & Password and Magic Link tabs', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();
  await page.getByRole('tab', { name: 'Magic Link' }).click();
  await expect(page.getByRole('button', { name: 'Send Magic Link' })).toBeVisible();
});

test('/app/settings renders all 6 tabs and opens 2FA Setup & Delete Account modals', async ({
  page,
}) => {
  await page.goto('/app/settings');
  await expect(page.getByRole('heading', { name: 'Account Settings' })).toBeVisible();

  for (const tabName of [
    'Profile',
    'Linked Sign-Ins',
    'Change Password',
    '2FA',
    'Active Sessions',
    'Export My Data',
  ]) {
    await expect(page.getByRole('tab', { name: tabName })).toBeVisible();
  }

  await page.getByRole('button', { name: 'Enable 2FA' }).click();
  await expect(
    page.getByRole('heading', { name: 'Set up Two-Factor Authentication' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Delete Account' }).click();
  await expect(page.getByRole('heading', { name: 'Delete Account' })).toBeVisible();
  await expect(page.getByPlaceholder('DELETE')).toBeVisible();
});
