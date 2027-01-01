import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { afterEach, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());

vi.mock('pg', () => ({
  Pool: class {
    query = query;
    connect = vi.fn();
  },
}));
vi.mock('@/lib/email', () => ({ sendVerificationEmail: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
});

it('disconnects the extension when the password changes, but not when that fails', async () => {
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/test');
  const { auth: real } = await import('./auth');
  const db: Record<string, Record<string, unknown>[]> = {
    users: [],
    sessions: [],
    accounts: [],
    verifications: [],
    two_factors: [],
    jwks: [],
  };
  // The real settings, with a database in memory.
  const auth = betterAuth({ ...real.options, database: memoryAdapter(db) });
  const post = (path: string, body: object, cookie = '') =>
    auth.handler(
      new Request(`http://localhost:3000/api/auth${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', cookie },
        body: JSON.stringify(body),
      }),
    );
  const login = { email: 'ada@example.com', password: 'correct horse' };
  expect((await post('/sign-up/email', { ...login, name: 'Ada' })).status).toBe(200);
  const user = db.users?.[0] ?? {};
  user.email_verified = true;
  const signedIn = await post('/sign-in/email', login);
  expect(signedIn.status).toBe(200);
  const cookie = signedIn.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');

  const change = (currentPassword: string) =>
    post(
      '/change-password',
      { currentPassword, newPassword: 'battery staple', revokeOtherSessions: true },
      cookie,
    );
  expect((await change('wrong password')).status).toBe(400);
  expect(query).not.toHaveBeenCalled();
  expect((await change(login.password)).status).toBe(200);
  expect(query).toHaveBeenCalledExactlyOnceWith('DELETE FROM extension_tokens WHERE user_id = $1', [
    user.id,
  ]);
});
