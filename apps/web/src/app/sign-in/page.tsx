'use client';

import { Button, Input, Tabs, TabsContent, TabsList, TabsTrigger } from '@resumeai/ui';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { AuthLayout } from '@/components/auth-layout';
import { OAuthButtons } from '@/components/oauth-buttons';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { authClient } from '@/lib/auth-client';

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handlePasswordSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await authClient.signIn.email(
        {
          email: email.trim(),
          password,
          callbackURL: '/app',
        },
        turnstileToken ? { headers: { 'x-turnstile-token': turnstileToken } } : undefined,
      );
      if (result.error) {
        setError(result.error.message || 'Invalid email or password.');
        return;
      }
      router.push('/app');
    } catch {
      setError('Unable to sign in right now.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMagicLink(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await authClient.signIn.magicLink(
        {
          email: email.trim(),
          callbackURL: '/app',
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
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Welcome back
          </h1>
          <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">
            Sign in to continue to Tailor.
          </p>
        </div>

        <Tabs defaultValue="password" className="w-full">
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
                    className="text-xs font-medium text-[var(--color-accent)] hover:underline"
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
                    className="absolute inset-y-0 right-2.5 flex items-center text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <TurnstileWidget onTokenChange={setTurnstileToken} />

              {error ? (
                <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600">
                  {error}
                </p>
              ) : null}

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

              <TurnstileWidget onTokenChange={setTurnstileToken} />

              {magicSent ? (
                <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                  Magic link sent! Check your inbox to sign in.
                </p>
              ) : null}

              {error ? (
                <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600">
                  {error}
                </p>
              ) : null}

              <Button type="submit" disabled={submitting} className="w-full justify-center gap-2">
                <span>{submitting ? 'Sending...' : 'Send Magic Link'}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        <OAuthButtons callbackURL="/app" />

        <p className="text-center text-xs text-[var(--color-text-muted)]">
          Don&apos;t have an account?{' '}
          <Link href="/sign-up" className="font-medium text-[var(--color-accent)] hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
