'use client';

import { useTranslations } from 'next-intl';
import { Button, Input, Tabs, TabsContent, TabsList, TabsTrigger } from '@resumeai/ui';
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
import { describeAuthError } from '@/lib/auth-errors';
import { safeReturnPath, withReturnPath } from '@/lib/return-path';

function SignInContent() {
  const t = useTranslations('PageSignIn');
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnPath = safeReturnPath(searchParams.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(() =>
    describeAuthError(searchParams.get('error')),
  );
  const [passwordReset, setPasswordReset] = useState(searchParams.get('reset') === '1');
  const [magicSent, setMagicSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function clearMessages() {
    setError(null);
    setPasswordReset(false);
    setMagicSent(false);
  }

  async function handlePasswordSignIn(e: FormEvent) {
    e.preventDefault();
    clearMessages();
    setSubmitting(true);
    try {
      const result = await authClient.signIn.email(
        {
          email: email.trim(),
          password,
        },
        turnstileToken ? { headers: { 'x-turnstile-token': turnstileToken } } : undefined,
      );
      if (result.error) {
        if (result.error.code === 'EMAIL_NOT_VERIFIED') {
          // The server has just emailed a fresh code.
          startNavigationProgress();
          router.push(
            withReturnPath(`/verify-email?email=${encodeURIComponent(email.trim())}`, returnPath),
          );
          return;
        }
        setError(result.error.message || t('invalidEmailOrPassword'));
        return;
      }
      startNavigationProgress();
      router.push(
        'twoFactorRedirect' in result.data ? withReturnPath('/two-factor', returnPath) : returnPath,
      );
    } catch {
      setError(t('unableToSignInRightNow'));
    } finally {
      setSubmitting(false);
      setAttempt((prev) => prev + 1);
    }
  }

  async function handleMagicLink(e: FormEvent) {
    e.preventDefault();
    clearMessages();
    setSubmitting(true);
    try {
      const result = await authClient.signIn.magicLink(
        {
          email: email.trim(),
          callbackURL: returnPath,
          errorCallbackURL: withReturnPath('/sign-in', returnPath),
        },
        turnstileToken ? { headers: { 'x-turnstile-token': turnstileToken } } : undefined,
      );
      if (result.error) {
        setError(result.error.message || t('failedToSendMagicLink'));
        return;
      }
      setMagicSent(true);
    } catch {
      setError(t('unableToSendMagicLinkRight'));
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
            {t('welcomeBack')}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            {t('signInToContinueToTailor')}
          </p>
        </div>

        <Tabs defaultValue="password" className="w-full" onValueChange={clearMessages}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="password">{t('emailPassword')}</TabsTrigger>
            <TabsTrigger value="magic">{t('magicLink')}</TabsTrigger>
          </TabsList>

          <TabsContent value="password" className="mt-4">
            <form onSubmit={(e) => void handlePasswordSignIn(e)} className="space-y-4">
              <div>
                <label htmlFor="signin-email" className="mb-1.5 block text-xs font-medium">
                  {t('emailAddress')}
                </label>
                <Input
                  id="signin-email"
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
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="signin-password" className="text-xs font-medium">
                    {t('password')}
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[var(--color-primary)] hover:underline"
                  >
                    {t('forgotPassword')}
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="signin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder={t('enterYourPassword')}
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

              {passwordReset ? (
                <FormMessage tone="success">{t('yourPasswordWasUpdatedSignIn')}</FormMessage>
              ) : null}

              {error ? <FormMessage tone="error">{error}</FormMessage> : null}

              <Button type="submit" disabled={submitting} className="w-full justify-center gap-2">
                <span>{submitting ? t('signingIn') : t('signIn')}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="magic" className="mt-4">
            <form onSubmit={(e) => void handleMagicLink(e)} className="space-y-4">
              <div>
                <label htmlFor="magic-email" className="mb-1.5 block text-xs font-medium">
                  {t('emailAddress')}
                </label>
                <Input
                  id="magic-email"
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

              {magicSent ? (
                <FormMessage tone="success">{t('magicLinkSentCheckYourInbox')}</FormMessage>
              ) : null}

              {error ? <FormMessage tone="error">{error}</FormMessage> : null}

              <Button type="submit" disabled={submitting} className="w-full justify-center gap-2">
                <span>{submitting ? t('sending') : t('sendMagicLink')}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        <OAuthButtons callbackURL={returnPath} />

        <p className="text-center text-xs text-[var(--color-text-secondary)]">
          {t('dontHaveAnAccount')}{' '}
          <Link
            href={withReturnPath('/sign-up', returnPath)}
            className="font-medium text-[var(--color-primary)] hover:underline"
          >
            {t('signUp')}
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInContent />
    </Suspense>
  );
}
