import { render } from '@react-email/components';
import { describe, expect, it, vi } from 'vitest';

import { AccountDeletedEmail } from '../emails/account-deleted-email';
import { DataExportEmail } from '../emails/data-export-email';
import { MagicLinkEmail } from '../emails/magic-link-email';
import { PasswordResetEmail } from '../emails/password-reset-email';
import { VerificationEmail } from '../emails/verification-email';
import { auth } from './auth';
import { verifyTurnstileToken } from './turnstile';

describe('Turnstile verification', () => {
  it('verifies token against Cloudflare siteverify when secret is configured', async () => {
    const prev = process.env.TURNSTILE_SECRET_KEY;
    process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA';
    const mockFetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    ) as unknown as typeof fetch;

    const ok = await verifyTurnstileToken('valid-token', '127.0.0.1', mockFetch);
    expect(ok.success).toBe(true);

    const missing = await verifyTurnstileToken('', '127.0.0.1', mockFetch);
    expect(missing.success).toBe(false);
    expect(missing.errorCodes).toContain('missing-input-response');

    process.env.TURNSTILE_SECRET_KEY = prev;
  });
});

describe('Transactional React Email templates', () => {
  it('renders all 5 Tailor email templates', async () => {
    const vHtml = await render(VerificationEmail({ code: '482913' }));
    expect(vHtml).toContain('482913');
    expect(vHtml).toContain('expires in 10 minutes');

    const mHtml = await render(
      MagicLinkEmail({ magicUrl: 'https://tailor.example.com/magic?t=2' }),
    );
    expect(mHtml).toContain('Open Magic Link');

    const pHtml = await render(
      PasswordResetEmail({ resetUrl: 'https://tailor.example.com/reset?t=3' }),
    );
    expect(pHtml).toContain('Reset Password');

    const dHtml = await render(
      DataExportEmail({ downloadUrl: 'https://storage.example.com/export.zip' }),
    );
    expect(dHtml).toContain('Download ZIP');

    const aHtml = await render(AccountDeletedEmail());
    expect(aHtml).toContain('permanently removed');
  });
});

describe('Auth rate limits', () => {
  it('never rate limits session checks, but still limits sign-in', async () => {
    const statuses = async (path: string, init?: RequestInit) => {
      const seen = new Set<number>();
      for (let i = 0; i < 40; i++) {
        const response = await auth.handler(
          new Request(`http://localhost:3000/api/auth${path}`, {
            ...init,
            headers: { 'x-forwarded-for': '203.0.113.7', 'content-type': 'application/json' },
          }),
        );
        seen.add(response.status);
      }
      return seen;
    };

    expect(await statuses('/get-session')).not.toContain(429);
    expect(await statuses('/token')).not.toContain(429);
    expect(await statuses('/sign-in/email', { method: 'POST', body: '{}' })).toContain(429);
  });
});
