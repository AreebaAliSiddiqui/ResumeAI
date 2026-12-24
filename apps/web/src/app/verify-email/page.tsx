'use client';

import { Button } from '@resumeai/ui';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { AuthLayout } from '@/components/auth-layout';
import { authClient } from '@/lib/auth-client';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const email = searchParams.get('email') || 'you@example.com';
  const [status, setStatus] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function handleResend() {
    setSending(true);
    setStatus(null);
    try {
      const result = await authClient.sendVerificationEmail({
        email,
        callbackURL: '/app',
      });
      if (result.error) {
        setStatus(result.error.message || 'Unable to resend verification email.');
      } else {
        setStatus('A fresh verification link has been sent.');
      }
    } catch {
      setStatus('Unable to resend verification email right now.');
    } finally {
      setSending(false);
    }
  }

  return (
    <AuthLayout>
      <div className="flex flex-col items-center space-y-5 py-4 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-accent)] text-white">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Check your email
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">
            We&apos;ve sent a verification link to{' '}
            <span className="font-medium text-[var(--color-text)]">{email}</span>
          </p>
        </div>

        {status ? (
          <p className="rounded-lg bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-text-muted)]">
            {status}
          </p>
        ) : null}

        <Button
          type="button"
          variant="outline"
          disabled={sending}
          onClick={() => void handleResend()}
          className="px-6"
        >
          {sending ? 'Sending...' : 'Resend Email'}
        </Button>

        <Link
          href="/sign-in"
          className="text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
        >
          Back to Sign In
        </Link>
      </div>
    </AuthLayout>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailContent />
    </Suspense>
  );
}
