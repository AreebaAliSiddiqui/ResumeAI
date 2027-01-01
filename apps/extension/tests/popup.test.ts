// @vitest-environment jsdom
import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Update } from '../src/state';

const HTML = readFileSync('static/popup.html', 'utf8');
const postMessage = vi.fn();
let show: (update: Update) => void;

function text(id: string): string {
  return document.getElementById(id)?.textContent ?? '';
}

beforeEach(async () => {
  vi.resetModules();
  postMessage.mockClear();
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(HTML)?.[1] ?? '';
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('browser', {
    runtime: {
      connect: () => ({
        postMessage,
        onMessage: { addListener: (fn: typeof show) => (show = fn) },
      }),
    },
    tabs: { TAB_ID_NONE: -1, query: () => Promise.resolve([{ id: 5 }]) },
  });
  await import('../src/popup');
});

describe('popup', () => {
  it('offers to sign in and save when signed out, in the dark theme if the system uses it', async () => {
    show({ state: { name: 'ready' }, connected: false });
    expect(text('title')).toBe('You are signed out');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    const button = document.getElementById('action') as HTMLButtonElement;
    expect(document.activeElement).toBe(button);
    button.click();
    expect(button.disabled).toBe(true);
    await vi.waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith({ name: 'save', tabId: 5 });
    });
  });

  it('has no buttons while it saves', () => {
    show({ state: { name: 'saving' }, connected: true });
    expect(text('title')).toBe('Saving this job…');
    expect([...document.querySelectorAll('button')].every((button) => button.hidden)).toBe(true);
  });

  it('says when AI was not used and when the page was shortened', () => {
    const state = {
      name: 'saved',
      title: 'Ingénieur <b>',
      usedAi: true,
      shortened: false,
    } as const;
    show({ state, connected: true });
    expect(text('text')).toBe('Ingénieur <b>');
    show({ state: { ...state, usedAi: false, shortened: true }, connected: true });
    expect(text('text')).toContain('Saved without AI');
    expect(text('text')).toContain('first 80,000 characters');
    expect(text('action')).toBe('Open Match Radar');
  });

  it('shows errors with a way to go on', () => {
    show({ state: { name: 'error', message: 'Offline.', canRetry: true }, connected: true });
    expect(document.getElementById('message')?.dataset.tone).toBe('error');
    document.getElementById('action')?.click();
    expect(postMessage).toHaveBeenCalledWith({ name: 'retry' });
    expect(text('secondary')).toBe('Save the open page instead');
  });

  it('asks to sign in again after the connection ended', () => {
    show({ state: { name: 'signed-out', reason: 'expired' }, connected: false });
    expect(text('title')).toBe('Sign in again');
    document.getElementById('action')?.click();
    expect(postMessage).toHaveBeenCalledWith({ name: 'sign-in' });
    // The popup can be open on another posting by now.
    expect(text('secondary')).toBe('Save the open page instead');
  });
});
