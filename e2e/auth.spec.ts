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

test('/app/settings sends signed-out visitors to sign in', async ({ page }) => {
  await page.goto('/app/settings');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('/reset-password without a valid link offers a new one', async ({ page }) => {
  await page.goto('/reset-password?error=INVALID_TOKEN');
  await expect(page.getByRole('heading', { name: 'Reset link expired' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Request a new link' })).toBeVisible();
});

test('code input supports paste, replacement and clearing a middle digit', async ({ page }) => {
  await page.goto('/two-factor');
  const box = (n: number) => page.getByLabel(`Digit ${String(n)} of 6`);
  await box(1).click();
  await page.keyboard.type('123456');
  await box(3).click();
  await page.keyboard.press('Delete');
  await expect(box(3)).toHaveValue('');
  await expect(box(4)).toHaveValue('4');
  await expect(page.getByRole('button', { name: 'Verify' })).toBeDisabled();
  await box(3).click();
  await page.keyboard.type('9');
  await expect(box(3)).toHaveValue('9');
  await expect(page.getByRole('button', { name: 'Verify' })).toBeEnabled();
});
