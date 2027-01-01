import { APP_ORIGIN } from './config.js';

export interface SignInAttempt {
  state: string;
  verifier: string;
  url: string;
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

const CONNECT_PATH = '/extension/connect';

export async function startSignIn(): Promise<SignInAttempt> {
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const query = new URLSearchParams({ state, challenge: base64url(new Uint8Array(digest)) });
  return { state, verifier, url: `${APP_ORIGIN}${CONNECT_PATH}?${query.toString()}` };
}

/** The one-time code that the connect page shows to this attempt, if this address holds it. */
export function readCode(address: string, attempt: SignInAttempt): string | null {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (url?.origin !== APP_ORIGIN || url.pathname !== CONNECT_PATH) return null;
  const fragment = new URLSearchParams(url.hash.slice(1));
  return fragment.get('state') === attempt.state ? fragment.get('code') : null;
}
