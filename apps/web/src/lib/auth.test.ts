import { render } from '@react-email/components';
import { describe, expect, it, vi } from 'vitest';

import { AccountDeletedEmail } from '../emails/account-deleted-email';
import { DataExportEmail } from '../emails/data-export-email';
import { MagicLinkEmail } from '../emails/magic-link-email';
import { PasswordResetEmail } from '../emails/password-reset-email';
import { VerificationEmail } from '../emails/verification-email';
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
    const vHtml = await render(
      VerificationEmail({ verifyUrl: 'https://tailor.example.com/verify?t=1', name: 'Faizan' }),
    );
    expect(vHtml).toContain('Verify Email');
    expect(vHtml).toContain('Hi Faizan,');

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
