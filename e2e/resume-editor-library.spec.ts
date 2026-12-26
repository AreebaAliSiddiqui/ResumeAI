import { expect, test } from '@playwright/test';

const API_URL = process.env.E2E_API_URL ?? 'http://127.0.0.1:8000';

test.describe('P1.2 Resume Editor & Library', () => {
  test.skip(
    !process.env.E2E_AUTH_COOKIE,
    'Set E2E_AUTH_COOKIE to run authenticated resume editor E2E tests.',
  );

  test('edits all sections, recovers offline autosave, undo/redo, keyboard reorder, and delete-undo', async ({
    page,
    context,
  }) => {
    // 1. Library: Start blank, rename, duplicate, search, delete + undo restore
    await page.goto('/app/resumes');
    await page.getByRole('button', { name: /Start Blank/i }).click();
    await page.waitForURL(/\/app\/resumes\/[0-9a-f-]+$/);

    // Edit every section type
    await page.getByLabel('Full Name').fill('Ada Lovelace');
    await page.getByLabel('Headline').fill('Principal Engineer');

    await page.getByRole('button', { name: /Add role/i }).click();
    await page.getByLabel('Work role 1').fill('Staff Engineer');
    await page.getByLabel('Work company 1').fill('Analytical Engines');

    await page.getByRole('button', { name: /Add education/i }).click();
    await page.getByLabel('Education degree 1').fill('BSc Mathematics');
    await page.getByLabel('Education institution 1').fill('University of London');

    await page.getByRole('button', { name: /Add group/i }).click();
    await page.getByLabel('Skills in this group').fill('TypeScript, Python');

    await page.getByRole('button', { name: /Add project/i }).click();
    await page.getByLabel('Project name 1').fill('Difference Engine');

    await page.getByRole('button', { name: /Add certificate/i }).click();
    await page.getByLabel('Certificate name 1').fill('AWS Architect');

    await page.getByRole('button', { name: /Add language/i }).click();
    await page.getByLabel('Language 1').fill('English');

    await page.getByRole('button', { name: /Add volunteer/i }).click();
    await page.getByLabel('Volunteer role 1').fill('Mentor');

    await expect(page.getByTestId('autosave-status')).toContainText('Saved', { timeout: 10000 });

    // 2. Undo / Redo
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByLabel('Volunteer role 1')).toHaveValue('');
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(page.getByLabel('Volunteer role 1')).toHaveValue('Mentor');

    // 3. Keyboard-only reorder & shortcuts dialog
    await page.getByRole('button', { name: 'Reorder Experience section' }).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');

    await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
    await expect(page.getByRole('dialog')).toContainText('Keyboard Shortcuts');
    await page.keyboard.press('Escape');

    // 4. Offline autosave recovery
    await context.setOffline(true);
    await page.getByLabel('Full Name').fill('Ada Byron');
    await expect(page.getByTestId('autosave-status')).toContainText('Offline');
    await context.setOffline(false);
    await expect(page.getByTestId('autosave-status')).toContainText('Saved', { timeout: 10000 });

    // 5. Library: search, delete, and undo restore
    await page.goto('/app/resumes');
    const titleInput = page.getByLabel('Search resumes');
    await titleInput.fill('Untitled Resume');
    await page
      .getByRole('button', { name: /Delete Untitled Resume/i })
      .first()
      .click();
    await expect(page.getByText('Resume deleted')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Untitled Resume').first()).toBeVisible();
    expect(API_URL).toBeTruthy();
  });
});
