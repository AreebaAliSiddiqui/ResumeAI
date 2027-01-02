import { afterEach, expect, it, vi } from 'vitest';

import { POST } from '@/app/r/[slug]/unlock/route';

const slug = 'aZ09_-aZ09_-aZ09_-aZ09';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function unlock(protocol: string): Promise<string | null> {
  const body = new FormData();
  body.set('password', 'open sesame');
  const response = await POST(
    new Request(`http://localhost/r/${slug}/unlock`, {
      method: 'POST',
      headers: { 'x-forwarded-proto': protocol },
      body,
    }),
    { params: Promise.resolve({ slug }) },
  );
  return response.headers.get('Set-Cookie');
}

it('keeps the cookie of a shared resume on secure connections only', async () => {
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ token: 'abc', expires_in: 60 })));
  // These words are part of the cookie, whatever the language of the interface is.
  const cookie = `share_access=abc; Path=/r/${slug}; Max-Age=60; HttpOnly; SameSite=Lax`;
  expect(await unlock('https')).toBe(`${cookie}; Secure`);
  expect(await unlock('http')).toBe(cookie);
});
