'use client';

import { useTranslations } from 'next-intl';
import { Button, Input } from '@resumeai/ui';
import { ArrowRight, Lock } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { AuthLayout } from '@/components/auth-layout';
import { FormMessage } from '@/components/form-message';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { authClient } from '@/lib/auth-client';

export default function ForgotPasswordPage() {
  const t = useTranslations('PageForgotPassword');
  const [email, setEmail] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await authClient.requestPasswordReset(
        {
          email: email.trim(),
          redirectTo: '/reset-password',
        },
        turnstileToken ? { headers: { 'x-turnstile-token': turnstileToken } } : undefined,
      );
      if (result.error) {
        setError(result.error.message || t('unableToSendResetLink'));
        return;
      }
      setSent(true);
    } catch {
      setError(t('somethingWentWrongPleaseTryAgain'));
    } finally {
      setSubmitting(false);
      setAttempt((prev) => prev + 1);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            {t('resetYourPassword')}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            {t('enterYourEmailAndWellSend')}
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="forgot-email" className="mb-1.5 block text-xs font-medium">
              {t('emailAddress')}
            </label>
            <Input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              placeholder={t('youExampleCom')}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
              }}
            />
          </div>

          <TurnstileWidget onTokenChange={setTurnstileToken} attempt={attempt} />

          {sent ? <FormMessage tone="success">{t('ifAnAccountExistsForThat')}</FormMessage> : null}

          {error ? <FormMessage tone="error">{error}</FormMessage> : null}

          <Button type="submit" disabled={submitting} className="w-full justify-center gap-2">
            <span>{submitting ? t('sending') : t('sendResetLink')}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <div className="text-center">
          <Link
            href="/sign-in"
            className="text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
          >
            {t('backToSignIn')}
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
