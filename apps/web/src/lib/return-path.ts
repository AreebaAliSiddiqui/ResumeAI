const DEFAULT_PATH = '/app';
const BASE = 'https://return.invalid';

/** Where to go after sign-in. Only paths of this site are allowed, never another address. */
export function safeReturnPath(next: string | null | undefined): string {
  if (!next?.startsWith('/')) return DEFAULT_PATH;
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return DEFAULT_PATH;
  }
  // "//evil.example" and "/\evil.example" change the origin, "/.//evil.example" the path.
  if (url.origin !== BASE || url.pathname.startsWith('//') || url.pathname.startsWith('/api/')) {
    return DEFAULT_PATH;
  }
  return `${url.pathname}${url.search}`;
}

/** Carries the return path along to the next page of the sign-in. */
export function withReturnPath(href: string, returnPath: string): string {
  if (returnPath === DEFAULT_PATH) return href;
  return `${href}${href.includes('?') ? '&' : '?'}next=${encodeURIComponent(returnPath)}`;
}
