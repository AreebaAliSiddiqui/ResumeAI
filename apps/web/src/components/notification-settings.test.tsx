// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { browserTimeZone } from '@/lib/applications';
import type { NotificationPreferences } from '@/lib/notifications-api';
import { render } from '@/test/render';
import { NotificationSettings } from './notification-settings';

let stored: NotificationPreferences;
let failing: boolean;
const changes: unknown[] = [];

function respond(url: string, init?: RequestInit): Response {
  if (url.endsWith('/api/auth/token')) return Response.json({ token: 'mock' });
  if (failing) return Response.json({}, { status: 500 });
  if (init?.method === 'PATCH') {
    const change = JSON.parse(init.body as string) as Partial<NotificationPreferences>;
    changes.push(change);
    stored = { ...stored, ...change };
  }
  return Response.json(stored);
}

beforeEach(() => {
  stored = { time_zone: 'Asia/Calcutta', follow_up_email: true, follow_up_in_app: true };
  failing = false;
  changes.length = 0;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => Promise.resolve(respond(url, init)));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(): void {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NotificationSettings />
    </QueryClientProvider>,
  );
}

it('saves only what was switched, and keeps the stored time zone', async () => {
  show();
  const email = await screen.findByLabelText<HTMLInputElement>(/Email me/);
  expect(email.checked).toBe(true);
  expect(screen.getByLabelText('Time zone').textContent).toBe('Asia/Calcutta');
  fireEvent.click(email);
  await screen.findByText('Saved.');
  expect(changes).toEqual([{ follow_up_email: false }]);
  expect(email.checked).toBe(false);
});

it('stores the time zone of the browser once', async () => {
  stored.time_zone = null;
  show();
  await waitFor(() => {
    expect(changes).toEqual([{ time_zone: browserTimeZone() }]);
  });
});

it('explains a failed change and keeps the old value', async () => {
  show();
  const email = await screen.findByLabelText<HTMLInputElement>(/Email me/);
  failing = true;
  fireEvent.click(email);
  await screen.findByText(/Could not save the change/);
  expect(email.checked).toBe(true);
});

it('can load again after an error', async () => {
  failing = true;
  show();
  const retry = await screen.findByText('Try again');
  failing = false;
  fireEvent.click(retry);
  await screen.findByLabelText(/Email me/);
});
