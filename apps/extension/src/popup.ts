import type { Command, Update } from './state.js';

interface View {
  title: string;
  text: string;
  tone?: 'error' | 'success';
  action?: [label: string, command: CommandName];
  secondary?: [label: string, command: CommandName];
}
type CommandName = Command['name'];

const SAVE_OTHER: [string, CommandName] = ['Save the open page instead', 'save'];

export function viewOf({ state, connected }: Update): View {
  switch (state.name) {
    case 'ready':
      return connected
        ? {
            title: 'Save this job',
            text: 'Adds the job on this page to your library and opens it in Match Radar.',
            action: ['Save this job', 'save'],
            secondary: ['Disconnect this browser', 'disconnect'],
          }
        : {
            title: 'You are signed out',
            text: 'Sign in to Tailor to save the job on this page to your library.',
            action: ['Sign in and save this job', 'save'],
          };
    case 'signed-out':
      return state.reason === 'expired'
        ? {
            title: 'Sign in again',
            text: 'Your connection to Tailor has ended. The job is saved as soon as you sign in.',
            action: ['Sign in', 'sign-in'],
            secondary: SAVE_OTHER,
          }
        : {
            title: 'Finish signing in',
            text: 'Choose Connect Firefox in the Tailor tab. The job is saved after that.',
            action: ['Open the sign-in page again', 'sign-in'],
            secondary: SAVE_OTHER,
          };
    case 'saving':
      return {
        title: 'Saving this job…',
        text: 'This can take up to a minute. You can close this window.',
      };
    case 'saved':
      return {
        title: 'Job saved',
        text: [
          state.title,
          state.usedAi
            ? ''
            : 'Saved without AI: your daily AI runs are used up, the text is very long, or the AI was unavailable. Check the requirements that were found.',
          state.shortened
            ? 'The page was very long, so only the first 80,000 characters were saved.'
            : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        tone: 'success',
        action: ['Open Match Radar', 'open-match'],
      };
    case 'error':
      return {
        title: 'The job was not saved',
        text: state.message,
        tone: 'error',
        action: state.canRetry ? ['Try again', 'retry'] : ['Try again', 'save'],
        ...(state.canRetry ? { secondary: SAVE_OTHER } : {}),
      };
  }
}

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found;
}

const port = browser.runtime.connect();

async function send(name: CommandName): Promise<void> {
  if (name === 'save') {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    port.postMessage({ name, tabId: tab?.id ?? browser.tabs.TAB_ID_NONE } satisfies Command);
  } else {
    port.postMessage({ name } satisfies Command);
  }
}

function setButton(id: string, content: View['action']): void {
  const button = element(id) as HTMLButtonElement;
  button.hidden = !content;
  button.disabled = false;
  button.textContent = content?.[0] ?? '';
  button.onclick = () => {
    button.disabled = true;
    if (content) void send(content[1]);
  };
}

function render(update: Update): void {
  const view = viewOf(update);
  element('title').textContent = view.title;
  element('text').textContent = view.text;
  element('message').dataset.tone = view.tone ?? '';
  setButton('action', view.action);
  setButton('secondary', view.secondary);
  // The focus is lost with the button that was pressed.
  if (view.action && document.activeElement === document.body) element('action').focus();
}

document.documentElement.classList.toggle(
  'dark',
  window.matchMedia('(prefers-color-scheme: dark)').matches,
);
port.onMessage.addListener((update) => {
  render(update as Update);
});
