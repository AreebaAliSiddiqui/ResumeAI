'use client';

import { useTranslations } from 'next-intl';
import { Button, Input } from '@resumeai/ui';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';

import { AuthLayout } from '@/components/auth-layout';
import { FormMessage } from '@/components/form-message';
import { startNavigationProgress } from '@/components/navigation-progress';
import { OAuthButtons } from '@/components/oauth-buttons';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { authClient } from '@/lib/auth-client';
import { safeReturnPath, withReturnPath } from '@/lib/return-path';

function SignUpContent() {
  const t = useTranslations('PageSignUp');
  const router = useRouter();
  const returnPath = safeReturnPath(useSearchParams().get('next'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await authClient.signUp.email(
        {
          name: name.trim(),
          email: email.trim(),
          password,
        },
        turnstileToken ? { headers: { 'x-turnstile-token': turnstileToken } } : undefined,
      );
      if (result.error) {
        setError(result.error.message || t('unableToCreateAccount'));
        return;
      }
      startNavigationProgress();
      router.push(
        withReturnPath(`/verify-email?email=${encodeURIComponent(email.trim())}`, returnPath),
      );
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
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            {t('signUp')}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            {t('createYourAccountStartTailoringYour')}
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="signup-name" className="mb-1.5 block text-xs font-medium">
              {t('fullName')}
            </label>
            <Input
              id="signup-name"
              type="text"
              required
              autoComplete="name"
              placeholder={t('johnDoe')}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
              }}
            />
          </div>

          <div>
            <label htmlFor="signup-email" className="mb-1.5 block text-xs font-medium">
              {t('emailAddress')}
            </label>
            <Input
              id="signup-email"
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

          <div>
            <label htmlFor="signup-password" className="mb-1.5 block text-xs font-medium">
              {t('password')}
            </label>
            <div className="relative">
              <Input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder={t('atLeast8Characters')}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => {
                  setShowPassword((prev) => !prev);
                }}
                aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                className="absolute inset-y-0 right-2.5 flex items-center text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <TurnstileWidget onTokenChange={setTurnstileToken} attempt={attempt} />

          {error ? <FormMessage tone="error">{error}</FormMessage> : null}

          <Button type="submit" disabled={submitting} className="w-full justify-center gap-2">
            <span>{submitting ? t('creatingAccount') : t('createAccount')}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <OAuthButtons callbackURL={returnPath} />

        <p className="text-center text-xs text-[var(--color-text-secondary)]">
          {t('alreadyHaveAnAccount')}{' '}
          <Link
            href={withReturnPath('/sign-in', returnPath)}
            className="font-medium text-[var(--color-primary)] hover:underline"
          >
            {t('signIn')}
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}

export default function SignUpPage() {
  return (
    <Suspense>
      <SignUpContent />
    </Suspense>
  );
}
