import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_DESCRIPTION } from '../src/job';
import type { Command, State, Update } from '../src/state';

vi.mock('../src/config', () => ({
  APP_ORIGIN: 'https://app.test',
  API_ORIGIN: 'https://api.test',
}));

const JOB_ID = '11111111-2222-3333-4444-555555555555';
const PAGE = {
  url: 'https://jobs.test/1',
  heading: 'Engineer',
  text: 'We are hiring an engineer with Python experience.',
};
const VALID = { token: 'rext_old', expires_at: '2999-01-01T00:00:00Z' };
const saved = (privacy: unknown = { provider: 'x' }) =>
  Response.json({ id: JOB_ID, title: 'Engineer', privacy }, { status: 201 });

type Listener = (...args: never[]) => void;

/** A stand-in for the parts of Firefox that the background script uses. */
async function start({ token }: { token?: typeof VALID } = {}) {
  vi.resetModules();
  const storage: Record<string, unknown> = token ? { token } : {};
  const opened: string[] = [];
  const tabs = new Map<number, string>();
  let onConnect: Listener = () => undefined;
  let onUpdated: Listener = () => undefined;
  const executeScript = vi.fn(() => Promise.resolve([PAGE]));
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  const setBadgeText = vi.fn();
  const createTab = vi.fn(({ url }: { url: string }) => Promise.resolve(opened.push(url)));
  vi.stubGlobal('fetch', fetchMock);
  const closeView = vi.fn();
  vi.stubGlobal('browser', {
    extension: { getViews: () => [{ close: closeView }] },
    storage: {
      local: {
        get: () => Promise.resolve({ ...storage }),
        set: (values: object) => Promise.resolve(Object.assign(storage, values)),
        remove: (key: string) => Promise.resolve(Reflect.deleteProperty(storage, key)),
      },
    },
    browserAction: { setBadgeText, setBadgeBackgroundColor: vi.fn() },
    runtime: { onConnect: { addListener: (fn: Listener) => (onConnect = fn) } },
    tabs: {
      executeScript,
      onUpdated: { addListener: (fn: Listener) => (onUpdated = fn) },
      get: (id: number) =>
        tabs.has(id) ? Promise.resolve({ url: tabs.get(id) }) : Promise.reject(new Error('gone')),
      create: createTab,
      update: (id: number, { url }: { url: string }) => Promise.resolve(tabs.set(id, url)),
    },
  });
  await import('../src/background');

  function openPopup() {
    const updates: Update[] = [];
    let onMessage: Listener = () => undefined;
    let onDisconnect: Listener = () => undefined;
    onConnect({
      postMessage: (update: Update) => updates.push(update),
      onMessage: { addListener: (fn: Listener) => (onMessage = fn) },
      onDisconnect: { addListener: (fn: Listener) => (onDisconnect = fn) },
    } as never);
    return {
      send: (command: Command) => {
        onMessage(command as never);
      },
      close: () => {
        onDisconnect();
      },
      last: () => updates.at(-1),
      shows: async (state: Partial<State>) => {
        await vi.waitFor(() => {
          expect(updates.at(-1)?.state).toMatchObject(state);
        });
      },
    };
  }
  /** The user approves on the connect page, which puts the code into its address. */
  function approve(tabId = 7) {
    const url = new URL(opened.at(-1) ?? '');
    const state = url.searchParams.get('state') ?? '';
    const address = `${url.href}#${new URLSearchParams({ state, code: 'the-code' }).toString()}`;
    tabs.set(tabId, address);
    onUpdated(tabId as never, { url: address } as never);
  }
  const visit = (url: string) => {
    onUpdated(1 as never, { url } as never);
  };
  return {
    closeView,
    createTab,
    storage,
    opened,
    tabs,
    executeScript,
    fetchMock,
    setBadgeText,
    openPopup,
    approve,
    visit,
  };
}

const SAVE: Command = { name: 'save', tabId: 3 };

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('saving while connected', () => {
  it('sends the page and opens Match Radar', async () => {
    const app = await start({ token: VALID });
    app.fetchMock.mockResolvedValue(saved());
    const popup = app.openPopup();
    popup.send(SAVE);
    await popup.shows({ name: 'saved', usedAi: true });
    await vi.waitFor(() => {
      expect(app.opened).toEqual([`https://app.test/app/jobs/${JOB_ID}/match`]);
    });
    const [url, init] = app.fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://api.test/v1/extension/jobs');
    expect(init).toMatchObject({
      credentials: 'omit',
      headers: { Authorization: 'Bearer rext_old' },
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      title: 'Engineer',
      description: PAGE.text,
      url: PAGE.url,
    });
  });

  it('keeps the popup open to say that AI was not used', async () => {
    const app = await start({ token: VALID });
    app.fetchMock.mockResolvedValue(saved(null));
    const popup = app.openPopup();
    popup.send(SAVE);
    await popup.shows({ name: 'saved', usedAi: false });
    expect(app.opened).toEqual([]);
    expect(app.closeView).not.toHaveBeenCalled();
    popup.send({ name: 'open-match' });
    await vi.waitFor(() => {
      expect(app.opened).toHaveLength(1);
    });
  });

  it('says that a very long page was shortened', async () => {
    const app = await start({ token: VALID });
    app.executeScript.mockResolvedValue([{ ...PAGE, text: `${PAGE.text} `.repeat(5000) }]);
    app.fetchMock.mockResolvedValue(saved());
    const popup = app.openPopup();
    popup.send(SAVE);
    await popup.shows({ name: 'saved', shortened: true });
    const body = JSON.parse(app.fetchMock.mock.calls[0]?.[1].body as string) as {
      description: string;
    };
    expect(body.description).toHaveLength(MAX_DESCRIPTION);
  });

  it('goes on after the popup closes, and shows the result once', async () => {
    const app = await start({ token: VALID });
    let answer: (response: Response) => void = () => undefined;
    app.fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const popup = app.openPopup();
    popup.send(SAVE);
    popup.send(SAVE);
    await vi.waitFor(() => {
      expect(app.fetchMock).toHaveBeenCalledTimes(1);
    });
    popup.close();
    answer(saved(null));
    await vi.waitFor(() => {
      expect(app.opened).toHaveLength(1);
    });
    expect(app.setBadgeText).toHaveBeenLastCalledWith({ text: '✓' });
    const again = app.openPopup();
    await again.shows({ name: 'saved', usedAi: false });
    again.close();
    await app.openPopup().shows({ name: 'ready' });
    expect(app.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says that the job is saved when its tab cannot be opened', async () => {
    const app = await start({ token: VALID });
    app.fetchMock.mockResolvedValue(saved());
    app.createTab.mockRejectedValueOnce(new Error('no window'));
    const popup = app.openPopup();
    popup.send(SAVE);
    await vi.waitFor(() => {
      expect(app.createTab).toHaveBeenCalledTimes(1);
    });
    await popup.shows({ name: 'saved' });
    popup.send({ name: 'open-match' });
    await vi.waitFor(() => {
      expect(app.opened).toHaveLength(1);
    });
    expect(popup.last()?.state.name).toBe('saved');
    expect(app.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows on the badge what goes on after the popup closed', async () => {
    const app = await start({ token: VALID });
    let answer: (response: Response) => void = () => undefined;
    app.fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const popup = app.openPopup();
    popup.send(SAVE);
    await popup.shows({ name: 'saving' });
    expect(app.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
    popup.close();
    expect(app.setBadgeText).toHaveBeenLastCalledWith({ text: '…' });
    const again = app.openPopup();
    answer(Response.json({ detail: 'no' }, { status: 401 }));
    await again.shows({ name: 'signed-out', reason: 'expired' });
    again.close();
    expect(app.setBadgeText).toHaveBeenLastCalledWith({ text: '!' });
  });

  it.each([
    [
      'a page without job text',
      () => Promise.resolve([{ ...PAGE, text: 'Loading' }]),
      'no job text',
    ],
    ['a page of Firefox', () => Promise.resolve([]), 'does not let extensions'],
    ['a protected page', () => Promise.reject(new Error('denied')), 'does not let extensions'],
  ])('explains %s without calling the API', async (_, read, message) => {
    const app = await start();
    app.executeScript.mockImplementation(read);
    const popup = app.openPopup();
    popup.send(SAVE);
    await popup.shows({ name: 'error', canRetry: false });
    expect(popup.last()?.state).toMatchObject({
      message: expect.stringContaining(message) as string,
    });
    expect(app.fetchMock).not.toHaveBeenCalled();
    expect(app.opened).toEqual([]);
  });

  it.each([
    ['offline', () => Promise.reject(new TypeError('failed')), 'Could not reach'],
    [
      'a timeout',
      () => Promise.reject(new DOMException('', 'TimeoutError')),
      'may be in your library',
    ],
    ['a rate limit', () => Promise.resolve(new Response('', { status: 429 })), 'Too many'],
    ['a server error', () => Promise.resolve(new Response('<h1>', { status: 502 })), 'went wrong'],
    ['a malformed answer', () => Promise.resolve(Response.json({ id: '../x' })), 'unexpected'],
  ])('keeps the job for another try after %s', async (_, respond, message) => {
    const app = await start({ token: VALID });
    app.fetchMock.mockImplementationOnce(respond).mockResolvedValue(saved());
    const popup = app.openPopup();
    popup.send(SAVE);
    await popup.shows({ name: 'error', canRetry: true });
    expect(popup.last()?.state).toMatchObject({
      message: expect.stringContaining(message) as string,
    });
    popup.send({ name: 'retry' });
    await popup.shows({ name: 'saved' });
    expect(app.executeScript).toHaveBeenCalledTimes(1);
  });
});

describe('signing in', () => {
  const newToken = { token: 'rext_new', expires_at: VALID.expires_at };

  it('resumes the save and reuses the sign-in tab', async () => {
    const app = await start();
    app.fetchMock
      .mockResolvedValueOnce(Response.json(newToken, { status: 201 }))
      .mockResolvedValueOnce(saved());
    const popup = app.openPopup();
    await popup.shows({ name: 'ready' });
    expect(popup.last()?.connected).toBe(false);
    popup.send(SAVE);
    await vi.waitFor(() => {
      expect(app.opened[0]).toMatch(/^https:\/\/app\.test\/extension\/connect\?/);
    });
    await vi.waitFor(() => {
      expect(app.closeView).toHaveBeenCalled();
    });
    popup.close();
    app.approve();
    await vi.waitFor(() => {
      expect(app.tabs.get(7)).toBe(`https://app.test/app/jobs/${JOB_ID}/match`);
    });
    expect(app.opened).toHaveLength(1);
    expect(app.storage).toEqual({ token: newToken });
    expect(JSON.stringify(app.storage)).not.toContain(PAGE.text);

    // The verifier that is sent belongs to the challenge in the address.
    const { code, code_verifier } = JSON.parse(
      app.fetchMock.mock.calls[0]?.[1].body as string,
    ) as Record<string, string>;
    expect(code).toBe('the-code');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code_verifier));
    expect(new URL(app.opened[0] ?? '').searchParams.get('challenge')).toBe(
      Buffer.from(digest).toString('base64url'),
    );
  });

  it('asks to sign in again when the token was revoked, then saves the same page', async () => {
    const app = await start({ token: VALID });
    app.fetchMock
      .mockResolvedValueOnce(Response.json({ detail: 'no' }, { status: 401 }))
      .mockResolvedValueOnce(Response.json(newToken, { status: 201 }))
      .mockResolvedValueOnce(saved());
    const popup = app.openPopup();
    popup.send(SAVE);
    await popup.shows({ name: 'signed-out', reason: 'expired' });
    expect(app.storage).toEqual({});
    popup.send({ name: 'sign-in' });
    await popup.shows({ name: 'signed-out', reason: 'waiting' });
    await vi.waitFor(() => {
      expect(app.opened).toHaveLength(1);
    });
    app.approve();
    await popup.shows({ name: 'saved' });
    expect(app.executeScript).toHaveBeenCalledTimes(1);
  });

  it('signs in first when the stored token has expired', async () => {
    const app = await start({ token: { ...VALID, expires_at: '2020-01-01T00:00:00Z' } });
    const popup = app.openPopup();
    popup.send(SAVE);
    await popup.shows({ name: 'signed-out', reason: 'waiting' });
    expect(app.fetchMock).not.toHaveBeenCalled();
  });

  it('ignores codes from other sites, pages and attempts', async () => {
    const app = await start();
    const popup = app.openPopup();
    popup.send(SAVE);
    await vi.waitFor(() => {
      expect(app.opened).toHaveLength(1);
    });
    const state = new URL(app.opened[0] ?? '').searchParams.get('state') ?? '';
    app.visit(`https://evil.test/extension/connect#state=${state}&code=x`);
    app.visit(`https://app.test/r/shared#state=${state}&code=x`);
    app.visit('https://app.test/extension/connect#state=other&code=x');
    app.visit('https://app.test/extension/connect');
    await Promise.resolve();
    expect(app.fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the job when the code is refused', async () => {
    const app = await start();
    app.fetchMock.mockResolvedValue(Response.json({ detail: 'Expired.' }, { status: 400 }));
    const popup = app.openPopup();
    popup.send(SAVE);
    await vi.waitFor(() => {
      expect(app.opened).toHaveLength(1);
    });
    app.approve();
    await popup.shows({ name: 'error', message: 'Expired.', canRetry: true });
    popup.send({ name: 'retry' });
    await popup.shows({ name: 'signed-out', reason: 'waiting' });
  });

  it('disconnects here and at Tailor, also when offline', async () => {
    const app = await start({ token: VALID });
    app.fetchMock.mockRejectedValue(new TypeError('offline'));
    const popup = app.openPopup();
    popup.send({ name: 'disconnect' });
    await vi.waitFor(() => {
      expect(app.fetchMock).toHaveBeenCalledWith(
        'https://api.test/v1/extension/token',
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
    expect(app.storage).toEqual({});
    expect(popup.last()).toEqual({ state: { name: 'ready' }, connected: false });
  });
});
