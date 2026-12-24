'use client';

import { Button, Input } from '@resumeai/ui';
import { ArrowRight, Eye, EyeOff, Lock } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';

import { AuthLayout } from '@/components/auth-layout';
import { FormMessage } from '@/components/form-message';
import { startNavigationProgress } from '@/components/navigation-progress';
import { authClient } from '@/lib/auth-client';

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await authClient.resetPassword({
        newPassword,
        token,
      });
      if (result.error) {
        setError(result.error.message || 'Unable to reset password.');
        return;
      }
      startNavigationProgress();
      router.push('/sign-in?reset=1');
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <AuthLayout>
        <div className="space-y-5 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Reset link expired
          </h1>
          <FormMessage tone="error">
            This password reset link has expired or was already used.
          </FormMessage>
          <Button asChild className="w-full">
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
          <Link
            href="/sign-in"
            className="inline-block text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
          >
            Back to Sign In
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Create new password
          </h1>
          <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            Enter a new password to continue.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="reset-password" className="mb-1.5 block text-xs font-medium">
              New password
            </label>
            <div className="relative">
              <Input
                id="reset-password"
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                }}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => {
                  setShowNew((prev) => !prev);
                }}
                aria-label={showNew ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-2.5 flex items-center text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reset-confirm-password" className="mb-1.5 block text-xs font-medium">
              Confirm password
            </label>
            <div className="relative">
              <Input
                id="reset-confirm-password"
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                }}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => {
                  setShowConfirm((prev) => !prev);
                }}
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-2.5 flex items-center text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error ? <FormMessage tone="error">{error}</FormMessage> : null}

          <Button type="submit" disabled={submitting} className="w-full justify-center gap-2">
            <span>{submitting ? 'Updating...' : 'Reset Password'}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <div className="text-center">
          <Link
            href="/sign-in"
            className="text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordContent />
    </Suspense>
  );
}
