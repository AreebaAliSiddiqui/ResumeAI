import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { BrowserContext } from '@playwright/test';

// The same as in playwright.config.ts.
const SECRET = 'e2e-only-secret-not-used-anywhere-else';
const PAGES = 'http://127.0.0.1:3000';

interface Crypto {
  symmetricEncodeJWT: (
    payload: object,
    secret: string,
    salt: string,
    expiresIn: number,
  ) => Promise<string>;
}

/**
 * Signs in on the server as well, where Playwright cannot mock the session. Without a database,
 * Better Auth keeps the whole session in an encrypted cookie.
 */
export async function signInOnServer(
  context: BrowserContext,
  user: { id: string; name: string; email: string; role: string },
): Promise<void> {
  const fromWeb = createRequire(resolve('apps/web/package.json'));
  const { symmetricEncodeJWT } = (await import(
    pathToFileURL(fromWeb.resolve('better-auth/crypto')).href
  )) as Crypto;
  const token = 'e2e-session-token';
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
  const data = {
    session: { id: 's', token, userId: user.id, createdAt: now, updatedAt: now, expiresAt },
    user: { ...user, emailVerified: true, createdAt: now, updatedAt: now },
    updatedAt: Date.now(),
    version: '1',
  };
  const signature = createHmac('sha256', SECRET).update(token).digest('base64');
  await context.addCookies([
    {
      name: 'better-auth.session_token',
      value: encodeURIComponent(`${token}.${signature}`),
      url: PAGES,
    },
    {
      name: 'better-auth.session_data',
      value: await symmetricEncodeJWT(data, SECRET, 'better-auth-session', 3600),
      url: PAGES,
    },
  ]);
}
