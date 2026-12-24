/** Rejects cross-site requests: these routes authenticate with the session cookie. */
export function isSameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  return site === null || site === 'same-origin';
}
