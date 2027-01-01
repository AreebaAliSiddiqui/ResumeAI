/** What the popup shows. The background script owns it, because the popup closes at any time. */
export type State =
  | { name: 'ready' }
  | { name: 'signed-out'; reason: 'expired' | 'waiting' }
  | { name: 'saving' }
  | { name: 'saved'; title: string; usedAi: boolean; shortened: boolean }
  | { name: 'error'; message: string; canRetry: boolean };

/** What the popup asks for. */
export type Command =
  { name: 'save'; tabId: number } | { name: 'sign-in' | 'retry' | 'open-match' | 'disconnect' };

export interface Update {
  state: State;
  connected: boolean;
}
