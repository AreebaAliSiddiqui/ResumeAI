import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

async function expectAccessible(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function installMocks(context: BrowserContext) {
  const item = (id: string, title: string, read: boolean) => ({
    id,
    type: 'follow_up_reminder',
    application_id: 'app-1',
    title,
    body: 'Fabrikam',
    read,
    created_at: '2026-06-15T09:00:00Z',
  });
  const state = {
    items: [item('1', 'Follow up: SRE', false), item('2', 'Follow up: QA', false)],
    fail: false,
  };
  await context.route('**/api/auth/get-session*', (route) =>
    route.fulfill({
      json: {
        session: { id: 's', token: 't', userId: 'u', expiresAt: '2099-01-01T00:00:00Z' },
        user: { id: 'u', name: 'Jane Doe', email: 'jane@example.com', emailVerified: true },
      },
    }),
  );
  await context.route('**/api/auth/token', (route) => route.fulfill({ json: { token: 'mock' } }));
  await context.route('**/v1/notifications**', (route) => {
    const request = route.request();
    const id = new URL(request.url()).pathname.split('/')[3];
    if (state.fail) return route.fulfill({ status: 500, json: {} });
    if (id === 'read-all') state.items.forEach((entry) => (entry.read = true));
    const found = state.items.find((entry) => entry.id === id);
    if (found) {
      found.read = (request.postDataJSON() as { read: boolean }).read;
      return route.fulfill({ json: found });
    }
    const unread = state.items.filter((entry) => !entry.read).length;
    return route.fulfill({ json: { unread_count: unread, items: state.items } });
  });
  return state;
}

test('notifications are read and unread', async ({ page, context }) => {
  const state = await installMocks(context);
  await page.goto('/app');
  await page.getByRole('button', { name: 'Notifications, 2 unread' }).click();
  const panel = page.getByRole('dialog', { name: 'Notifications' });
  await expectAccessible(page);
  await panel.getByRole('button', { name: 'Mark as read: Follow up: SRE' }).click();
  await expect(panel.getByText('1 unread')).toBeVisible();
  await panel.getByRole('button', { name: 'Mark as unread: Follow up: SRE' }).click();
  await expect(panel.getByText('2 unread')).toBeVisible();
  await panel.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(panel.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeFocused();

  state.items.forEach((entry) => (entry.read = false));
  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  await panel.getByRole('link', { name: 'Follow up: QA' }).click();
  await expect(page).toHaveURL(/\/app\/applications\?open=app-1/);
  await expect.poll(() => state.items[1]?.read).toBe(true);
});

test('the notification centre explains errors and emptiness', async ({ page, context }) => {
  const state = await installMocks(context);
  state.fail = true;
  await page.goto('/app');
  await page.getByRole('button', { name: 'Notifications' }).click();
  await expect(page.getByText('Could not load your notifications.')).toBeVisible();
  state.fail = false;
  state.items = [];
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
});

test('unsubscribing needs one click and no account', async ({ page, context }) => {
  const calls: { method: string; token: string | null; cookie: string | undefined }[] = [];
  let status = 500;
  await context.addCookies([
    { name: 'better-auth.session_token', value: 'session', url: 'http://localhost:8000' },
  ]);
  await context.route('**/v1/notifications/unsubscribe**', async (route) => {
    const request = route.request();
    calls.push({
      method: request.method(),
      token: new URL(request.url()).searchParams.get('token'),
      cookie: (await request.allHeaders()).cookie,
    });
    return route.fulfill({ status, json: { email_type: 'follow_up_reminder' } });
  });
  await page.goto('/unsubscribe?token=a.b.c');
  const button = page.getByRole('button', { name: 'Unsubscribe' });
  await expect(button).toBeVisible();
  await expectAccessible(page);
  expect(calls).toEqual([]);
  await button.click();
  await expect(page.getByText('Could not unsubscribe you.')).toBeVisible();
  status = 400;
  await button.click();
  await expect(page.getByText('This unsubscribe link is not valid.')).toBeVisible();
  status = 200;
  await button.click();
  await expect(page.getByRole('heading', { name: 'You are unsubscribed' })).toBeFocused();
  expect(calls).toHaveLength(3);
  expect(calls[2]).toEqual({ method: 'POST', token: 'a.b.c', cookie: undefined });

  await page.goto('/unsubscribe');
  await expect(page.getByText('This link is incomplete.')).toBeVisible();
  await expect(button).toHaveCount(0);
});
