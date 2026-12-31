'use client';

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
        setError(result.error.message || 'Invalid email or password.');
        return;
      }
      startNavigationProgress();
      router.push(
        'twoFactorRedirect' in result.data ? withReturnPath('/two-factor', returnPath) : returnPath,
      );
    } catch {
      setError('Unable to sign in right now.');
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
        setError(result.error.message || 'Failed to send magic link.');
        return;
      }
      setMagicSent(true);
    } catch {
      setError('Unable to send magic link right now.');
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
            Welcome back
          </h1>
          <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            Sign in to continue to Tailor.
          </p>
        </div>

        <Tabs defaultValue="password" className="w-full" onValueChange={clearMessages}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="password">Email &amp; Password</TabsTrigger>
            <TabsTrigger value="magic">Magic Link</TabsTrigger>
          </TabsList>

          <TabsContent value="password" className="mt-4">
            <form onSubmit={(e) => void handlePasswordSignIn(e)} className="space-y-4">
              <div>
                <label htmlFor="signin-email" className="mb-1.5 block text-xs font-medium">
                  Email address
                </label>
                <Input
                  id="signin-email"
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

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="signin-password" className="text-xs font-medium">
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[var(--color-primary)] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="signin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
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
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-2.5 flex items-center text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <TurnstileWidget onTokenChange={setTurnstileToken} attempt={attempt} />

              {passwordReset ? (
                <FormMessage tone="success">
                  Your password was updated. Sign in with your new password.
                </FormMessage>
              ) : null}

              {error ? <FormMessage tone="error">{error}</FormMessage> : null}

              <Button type="submit" disabled={submitting} className="w-full justify-center gap-2">
                <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="magic" className="mt-4">
            <form onSubmit={(e) => void handleMagicLink(e)} className="space-y-4">
              <div>
                <label htmlFor="magic-email" className="mb-1.5 block text-xs font-medium">
                  Email address
                </label>
                <Input
                  id="magic-email"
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

              <TurnstileWidget onTokenChange={setTurnstileToken} attempt={attempt} />

              {magicSent ? (
                <FormMessage tone="success">
                  Magic link sent! Check your inbox to sign in.
                </FormMessage>
              ) : null}

              {error ? <FormMessage tone="error">{error}</FormMessage> : null}

              <Button type="submit" disabled={submitting} className="w-full justify-center gap-2">
                <span>{submitting ? 'Sending...' : 'Send Magic Link'}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        <OAuthButtons callbackURL={returnPath} />

        <p className="text-center text-xs text-[var(--color-text-secondary)]">
          Don&apos;t have an account?{' '}
          <Link
            href={withReturnPath('/sign-up', returnPath)}
            className="font-medium text-[var(--color-primary)] hover:underline"
          >
            Sign up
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
