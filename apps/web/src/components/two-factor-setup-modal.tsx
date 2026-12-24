'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from '@resumeai/ui';
import { ArrowRight, Check, Copy } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';

import { OtpInput } from '@/components/otp-input';
import { authClient } from '@/lib/auth-client';

interface TwoFactorSetupModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEnabled: () => void;
}

export function TwoFactorSetupModal({ open, onOpenChange, onEnabled }: TwoFactorSetupModalProps) {
  const [password, setPassword] = useState('');
  const [totpUri, setTotpUri] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!totpUri) {
      setQrDataUrl('');
      return;
    }
    const url = new URL(totpUri);
    const secret = url.searchParams.get('secret') || '';
    setSecretKey(secret);
    void QRCode.toDataURL(totpUri, { width: 180, margin: 1 }).then(setQrDataUrl);
  }, [totpUri]);

  async function handleStartEnable(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await authClient.twoFactor.enable({ password });
      if (result.error) {
        setError(result.error.message || 'Unable to initialize 2FA setup.');
        return;
      }
      if ('totpURI' in result.data) {
        setTotpUri(result.data.totpURI);
        setBackupCodes(result.data.backupCodes);
      }
    } catch {
      setError('Unable to initialize 2FA setup.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyTotp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await authClient.twoFactor.verifyTotp({ code });
      if (result.error) {
        setError(result.error.message || 'Invalid 6-digit code.');
        return;
      }
      onEnabled();
      onOpenChange(false);
    } catch {
      setError('Verification failed. Please retry.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopySecret() {
    if (!secretKey) return;
    await navigator.clipboard.writeText(secretKey);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 1800);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Set up Two-Factor Authentication</DialogTitle>
          <DialogDescription>
            Scan the QR code with your authenticator app (e.g. Google Authenticator).
          </DialogDescription>
        </DialogHeader>

        {!totpUri ? (
          <form onSubmit={(e) => void handleStartEnable(e)} className="space-y-4">
            <div>
              <label htmlFor="tfa-password" className="mb-1.5 block text-xs font-medium">
                Confirm your password to generate a secret
              </label>
              <Input
                id="tfa-password"
                type="password"
                required
                placeholder="Current password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
              />
            </div>
            {error ? (
              <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600">
                {error}
              </p>
            ) : null}
            <Button type="submit" disabled={loading} className="w-full justify-center gap-2">
              <span>{loading ? 'Generating...' : 'Continue'}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleVerifyTotp(e)} className="space-y-5">
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="TOTP QR code"
                  width={144}
                  height={144}
                  className="rounded-xl border border-[var(--color-border)] bg-white p-2"
                />
              ) : null}
              <div className="w-full flex-1 space-y-2">
                <p className="text-xs font-medium text-[var(--color-text)]">Secret Key</p>
                <div className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2">
                  <code className="flex-1 truncate font-mono text-xs text-[var(--color-text)]">
                    {secretKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopySecret()}
                    aria-label="Copy secret key"
                    className="text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {backupCodes.length > 0 ? (
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    Save your backup codes:{' '}
                    <span className="font-mono">{backupCodes.slice(0, 2).join(', ')}...</span>
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--color-text)]">
                Enter the 6-digit code to verify
              </p>
              <OtpInput value={code} onChange={setCode} />
            </div>

            {error ? (
              <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600">
                {error}
              </p>
            ) : null}

            <Button
              type="submit"
              disabled={loading || code.length < 6}
              className="w-full justify-center gap-2"
            >
              <span>{loading ? 'Verifying...' : 'Verify & Enable'}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
