'use client';

import { Button, Input } from '@resumeai/ui';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { AuthLayout } from '@/components/auth-layout';
import { OtpInput } from '@/components/otp-input';
import { authClient } from '@/lib/auth-client';

export default function TwoFactorPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = useBackup
        ? await authClient.twoFactor.verifyBackupCode({ code: backupCode.trim() })
        : await authClient.twoFactor.verifyTotp({ code });
      if (result.error) {
        setError(result.error.message || 'Invalid verification code.');
        return;
      }
      router.push('/app');
    } catch {
      setError('Unable to verify code. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-accent)] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Two-Factor Authentication
          </h1>
          <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">
            {useBackup
              ? 'Enter one of your recovery backup codes.'
              : 'Enter the 6-digit code from your authenticator app.'}
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {useBackup ? (
            <div>
              <label htmlFor="backup-code" className="mb-1.5 block text-xs font-medium">
                Backup code
              </label>
              <Input
                id="backup-code"
                type="text"
                required
                placeholder="XXXX-XXXX"
                value={backupCode}
                onChange={(e) => {
                  setBackupCode(e.target.value);
                }}
                className="font-mono"
              />
            </div>
          ) : (
            <OtpInput value={code} onChange={setCode} />
          )}

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setUseBackup((prev) => !prev);
                setError(null);
              }}
              className="text-xs font-medium text-[var(--color-accent)] hover:underline"
            >
              {useBackup ? 'Use authenticator app code' : 'Use a backup code'}
            </button>
          </div>

          {error ? (
            <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600">
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            disabled={submitting || (!useBackup && code.length < 6)}
            className="w-full justify-center gap-2"
          >
            <span>{submitting ? 'Verifying...' : 'Verify'}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
