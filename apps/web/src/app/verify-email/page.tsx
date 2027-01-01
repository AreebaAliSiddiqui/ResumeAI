'use client';

import { Button, Input } from '@resumeai/ui';
import { ArrowRight, Mail } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';

import { AuthLayout } from '@/components/auth-layout';
import { FormMessage } from '@/components/form-message';
import { startNavigationProgress } from '@/components/navigation-progress';
import { isCompleteOtp, OtpInput } from '@/components/otp-input';
import { authClient } from '@/lib/auth-client';
import { safeReturnPath, withReturnPath } from '@/lib/return-path';

const RESEND_COOLDOWN_SECONDS = 30;

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get('email') ?? '';
  const returnPath = safeReturnPath(searchParams.get('next'));
  const [email, setEmail] = useState(initialEmail);
  const [codeSent, setCodeSent] = useState(Boolean(initialEmail));
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [pending, setPending] = useState<'verify' | 'send' | null>(null);
  const [cooldown, setCooldown] = useState(initialEmail ? RESEND_COOLDOWN_SECONDS : 0);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = setTimeout(() => {
      setCooldown(cooldown - 1);
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [cooldown]);

  async function sendCode() {
    setMessage(null);
    setPending('send');
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: 'email-verification',
      });
      if (result.error) {
        setMessage({ tone: 'error', text: result.error.message || 'Unable to send a code.' });
        return;
      }
      setCode('');
      setCodeSent(true);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setMessage({
        tone: 'success',
        text: 'If that address needs verifying, a new code is on its way.',
      });
    } catch {
      setMessage({ tone: 'error', text: 'Unable to send a code right now.' });
    } finally {
      setPending(null);
    }
  }

  async function handleVerify() {
    setMessage(null);
    setPending('verify');
    try {
      const result = await authClient.emailOtp.verifyEmail({ email: email.trim(), otp: code });
      if (result.error) {
        setCode('');
        setMessage({
          tone: 'error',
          text:
            result.error.code === 'INVALID_OTP'
              ? 'That code is incorrect or was already used.'
              : result.error.code === 'OTP_EXPIRED'
                ? 'That code has expired. Request a new one.'
                : result.error.code === 'TOO_MANY_ATTEMPTS'
                  ? 'Too many incorrect attempts. Request a new code.'
                  : result.error.message || 'Unable to verify that code.',
        });
        return;
      }
      startNavigationProgress();
      router.push(returnPath);
    } catch {
      setMessage({ tone: 'error', text: 'Unable to verify that code right now.' });
    } finally {
      setPending(null);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void (codeSent ? handleVerify() : sendCode());
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-primary)] text-[var(--color-primary-foreground)]">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            {codeSent ? 'Check your email' : 'Verify your email'}
          </h1>
          <p className="mt-1.5 max-w-full break-words text-sm text-[var(--color-text-secondary)]">
            {codeSent ? (
              <>
                Enter the 6-digit code we sent to{' '}
                <span className="font-medium text-[var(--color-text)]">{email}</span>
              </>
            ) : (
              'Enter your email and we’ll send you a 6-digit code.'
            )}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {codeSent ? (
            <OtpInput value={code} onChange={setCode} />
          ) : (
            <div>
              <label htmlFor="verify-email" className="mb-1.5 block text-xs font-medium">
                Email address
              </label>
              <Input
                id="verify-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                }}
              />
            </div>
          )}

          {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}

          <Button
            type="submit"
            disabled={pending !== null || (codeSent && !isCompleteOtp(code))}
            className="w-full"
          >
            {codeSent
              ? pending === 'verify'
                ? 'Verifying...'
                : 'Verify Email'
              : pending === 'send'
                ? 'Sending...'
                : 'Send Code'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>

        <div className="flex flex-col items-center gap-3 text-xs">
          {codeSent ? (
            <button
              type="button"
              disabled={pending !== null || cooldown > 0}
              onClick={() => void sendCode()}
              className="font-medium text-[var(--color-primary)] hover:underline disabled:cursor-not-allowed disabled:text-[var(--color-text-secondary)] disabled:no-underline"
            >
              {cooldown > 0 ? `Resend code in ${String(cooldown)}s` : 'Resend code'}
            </button>
          ) : null}
          <Link
            href={withReturnPath('/sign-in', returnPath)}
            className="font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
          >
            Back to Sign In
          </Link>
        </div>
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
