// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { render } from '@/test/render';
import { ConnectExtension } from './connect-extension';
import { ExtensionConnections } from './extension-connections';

const CONNECTION = {
  id: 'c1',
  created_at: '2026-12-30T10:00:00Z',
  expires_at: '2027-01-06T10:00:00Z',
};
const api = vi.fn<(method: string, path: string, body: unknown) => Response>();

beforeEach(() => {
  api.mockReset();
  window.location.hash = '';
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/auth/token')) return Promise.resolve(Response.json({ token: 'mock' }));
    const body = init?.body ? (JSON.parse(init.body as string) as unknown) : null;
    const path = url.slice(url.indexOf('/v1/'));
    return Promise.resolve(api(init?.method ?? 'GET', path, body));
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const connect = () => screen.getByRole('button', { name: 'Connect Firefox' });

it('hands the code to the extension only after the user approves', async () => {
  api.mockReturnValue(Response.json({ code: 'one-time' }, { status: 201 }));
  render(<ConnectExtension state="the-state" challenge="the-challenge" email="ada@example.com" />);
  expect(screen.getByText('ada@example.com')).toBeTruthy();
  expect(api).not.toHaveBeenCalled();
  fireEvent.click(connect());
  await screen.findByText(/Your job is being saved/);
  expect(api).toHaveBeenCalledWith('POST', '/v1/extension/codes', {
    code_challenge: 'the-challenge',
  });
  expect(window.location.hash).toBe('#state=the-state&code=one-time');
});

it('explains a failed connection and allows another try', async () => {
  api.mockReturnValue(Response.json({ detail: 'Rate limit exceeded.' }, { status: 429 }));
  render(<ConnectExtension state="s" challenge="c" email="ada@example.com" />);
  fireEvent.click(connect());
  await screen.findByText('Rate limit exceeded.');
  expect(connect()).toHaveProperty('disabled', false);
  expect(window.location.hash).toBe('');
});

it('lists connected browsers and disconnects one, even if it is already gone', async () => {
  let rows = [CONNECTION];
  api.mockImplementation((method) => {
    if (method === 'GET') return Response.json(rows);
    rows = [];
    return Response.json({ detail: 'Connection not found.' }, { status: 404 });
  });
  render(<ExtensionConnections />);
  fireEvent.click(await screen.findByRole('button', { name: /^Disconnect the browser/ }));
  await screen.findByText('No browser is connected.');
  expect(api).toHaveBeenCalledWith('DELETE', '/v1/extension/connections/c1', null);
});

it('says when the list cannot be loaded or a browser cannot be disconnected', async () => {
  api.mockImplementation(() => Response.json({}, { status: 500 }));
  render(<ExtensionConnections />);
  await screen.findByText('Unable to load your connected browsers.');
  cleanup();

  api.mockImplementation((method) =>
    method === 'GET' ? Response.json([CONNECTION]) : Response.json({}, { status: 500 }),
  );
  render(<ExtensionConnections />);
  fireEvent.click(await screen.findByRole('button', { name: /^Disconnect the browser/ }));
  await screen.findByText('Unable to disconnect that browser.');
  expect(screen.getByRole('button', { name: /^Disconnect the browser/ })).toBeTruthy();
});
