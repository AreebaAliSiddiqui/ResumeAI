import { expect, test } from '@playwright/test';

const user = { id: 'u1', name: 'Nav Tester', email: 'nav@example.test', emailVerified: true };

test('signed-in users stay in the workspace when they open the legal pages', async ({ page }) => {
  const now = new Date().toISOString();
  await page.route('**/api/auth/get-session*', (route) =>
    route.fulfill({
      json: {
        session: { id: 's1', userId: 'u1', token: 't', expiresAt: now, createdAt: now },
        user: { ...user, createdAt: now, updatedAt: now },
      },
    }),
  );
  await page.goto('/app');
  await expect(page.getByText(user.name)).toBeVisible();
  const menu = page.getByRole('button', { name: 'Open user menu' });
  await menu.click();
  await expect(page.getByRole('menuitem', { name: 'Landing Page' })).toHaveCount(0);

  await page.getByRole('menuitem', { name: 'Privacy Policy' }).click();
  await expect(page).toHaveURL(/\/app\/privacy$/);
  await expect(page.getByRole('heading', { name: 'Privacy Policy', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Workspace navigation' })).toBeVisible();
  await expect(page.getByText(user.name)).toBeVisible();

  await menu.click();
  await page.getByRole('menuitem', { name: 'Terms of Service' }).click();
  await expect(page).toHaveURL(/\/app\/terms$/);
  await page.getByRole('main').getByRole('link', { name: 'Privacy Policy' }).click();
  await expect(page).toHaveURL(/\/app\/privacy$/);

  await page.goto('/privacy');
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL(/\/app$/);
});

test('shows progress while a page loads and marks the current section', async ({ page }) => {
  await page.goto('/app');
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Dashboard');
  await nav.getByRole('link', { name: 'Documents' }).click();
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Documents');
  await expect(page.locator('.nav-progress')).toHaveCount(0);

  // Hold the next page back so that the bar is on screen long enough to see.
  await page.route(/\/sign-in\?_rsc=/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await page.getByRole('button', { name: 'Open user menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign In' }).click();
  await expect(page.locator('.nav-progress')).toBeAttached();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.locator('.nav-progress')).toHaveCount(0);
});
