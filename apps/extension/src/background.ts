import { ApiError, exchangeCode, revokeToken, saveJob, type Token } from './api.js';
import { APP_ORIGIN } from './config.js';
import { prepareJob, type PageText, type PreparedJob } from './job.js';
import { readCode, startSignIn, type SignInAttempt } from './sign-in.js';
import type { Command, State, Update } from './state.js';

let state: State = { name: 'ready' };
/** The page that is being saved. Kept in memory only, so that it survives a sign-in. */
let pending: PreparedJob | null = null;
let attempt: SignInAttempt | null = null;
let connectTabId: number | null = null;
let savedJobId = '';
let popup: browser.runtime.Port | null = null;

async function readToken(): Promise<string | null> {
  const { token } = (await browser.storage.local.get('token')) as { token?: Token };
  return token && Date.parse(token.expires_at) > Date.now() ? token.token : null;
}

/** Whether the user has to do something before the save can go on. */
function isWaiting(): boolean {
  return state.name === 'error' || (state.name === 'signed-out' && state.reason === 'expired');
}

/** With the popup closed, the badge says that there is something to read. */
function updateBadge(): void {
  const badge =
    state.name === 'saved' ? '✓' : state.name === 'saving' ? '…' : isWaiting() ? '!' : '';
  void browser.browserAction.setBadgeText({ text: popup ? '' : badge });
}

async function show(next: State): Promise<void> {
  state = next;
  updateBadge();
  const update: Update = { state, connected: (await readToken()) !== null };
  popup?.postMessage(update);
}

function describe(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
}

async function readPage(tabId: number): Promise<void> {
  pending = null;
  attempt = null;
  connectTabId = null;
  // Fails, or has no result, on pages of Firefox itself and on addons.mozilla.org.
  const results = await browser.tabs
    .executeScript(tabId, { file: '/read-page.js' })
    .catch(() => []);
  const page = (results as (PageText | undefined)[])[0];
  if (!page) {
    await show({
      name: 'error',
      message: 'Firefox does not let extensions read this page. Open the job posting in a tab.',
      canRetry: false,
    });
    return;
  }
  pending = prepareJob(page);
  if (!pending) {
    await show({
      name: 'error',
      message:
        'There is no job text on this page. If the posting is still loading, wait and try again. If it is shown inside another page, open it on its own.',
      canRetry: false,
    });
    return;
  }
  await savePending();
}

async function savePending(): Promise<void> {
  if (!pending) return;
  await show({ name: 'saving' });
  const token = await readToken();
  if (!token) {
    await signIn();
    return;
  }
  const { request, shortened } = pending;
  let usedAi: boolean;
  try {
    const { id, title, ...job } = await saveJob(request, token);
    usedAi = job.usedAi;
    pending = null;
    savedJobId = id;
    await show({ name: 'saved', title, usedAi, shortened });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await browser.storage.local.remove('token');
      await show({ name: 'signed-out', reason: 'expired' });
      return;
    }
    await show({ name: 'error', message: describe(error), canRetry: true });
    return;
  }
  // The popup closes with the new tab, so notes about the save must be read first.
  if (!popup || (usedAi && !shortened)) await openMatch();
}

/** Firefox does not always close the popup when a tab opens, and it would cover the new page. */
function closePopup(): void {
  for (const view of browser.extension.getViews({ type: 'popup' })) view.close();
}

async function openMatch(): Promise<void> {
  try {
    await openMatchTab();
    closePopup();
  } catch {
    // For example, no window is open. The job is saved, so offer to open it again.
    await show(state);
  }
}

async function openMatchTab(): Promise<void> {
  const url = `${APP_ORIGIN}/app/jobs/${savedJobId}/match`;
  const tabId = connectTabId;
  connectTabId = null;
  if (tabId !== null) {
    // Signing in left a tab open. Use it, unless it was closed or shows something else by now.
    const tab = await browser.tabs.get(tabId).catch(() => null);
    if (tab?.url?.startsWith(`${APP_ORIGIN}/extension/connect`)) {
      await browser.tabs.update(tabId, { url });
      return;
    }
  }
  await browser.tabs.create({ url });
}

async function signIn(): Promise<void> {
  attempt = await startSignIn();
  await show({ name: 'signed-out', reason: 'waiting' });
  await browser.tabs.create({ url: attempt.url });
  closePopup();
}

async function finishSignIn(tabId: number, code: string, verifier: string): Promise<void> {
  connectTabId = tabId;
  await show({ name: 'saving' });
  try {
    const token = await exchangeCode(code, verifier);
    await browser.storage.local.set({ token });
  } catch (error) {
    await show({ name: 'error', message: describe(error), canRetry: true });
    return;
  }
  await savePending();
}

async function disconnect(): Promise<void> {
  const token = await readToken();
  await browser.storage.local.remove('token');
  await show({ name: 'ready' });
  // Offline, the token stays valid at Tailor until it expires or is ended in Settings.
  if (token) await revokeToken(token).catch(() => undefined);
}

async function run(command: Command): Promise<void> {
  if (state.name === 'saving') return;
  if (command.name === 'save') {
    state = { name: 'saving' };
    await readPage(command.tabId);
  } else if (command.name === 'sign-in') await signIn();
  else if (command.name === 'retry') await savePending();
  else if (command.name === 'open-match') await openMatch();
  else await disconnect();
}

// The default is red, which looks like an error.
void browser.browserAction.setBadgeBackgroundColor({ color: '#164534' });

browser.runtime.onConnect.addListener((port) => {
  popup = port;
  port.onMessage.addListener((command) => {
    void run(command as Command);
  });
  port.onDisconnect.addListener(() => {
    if (popup !== port) return;
    popup = null;
    // The result was read, so the next click starts with the page that is open then.
    if (state.name === 'saved' || (state.name === 'error' && !pending)) state = { name: 'ready' };
    updateBadge();
  });
  void show(state);
});

// The permission for the Tailor address makes these addresses visible, and no others.
browser.tabs.onUpdated.addListener((tabId, { url }) => {
  if (!url || !attempt) return;
  const code = readCode(url, attempt);
  if (!code) return;
  const { verifier } = attempt;
  attempt = null;
  void finishSignIn(tabId, code, verifier);
});
