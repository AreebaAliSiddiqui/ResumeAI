'use client';

import { useTranslations } from 'next-intl';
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

import { BackupCodes } from '@/components/backup-codes';
import { FormMessage } from '@/components/form-message';
import { isCompleteOtp, OtpInput } from '@/components/otp-input';
import { authClient } from '@/lib/auth-client';

interface TwoFactorSetupModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEnabled: () => void;
}

export function TwoFactorSetupModal({ open, onOpenChange, onEnabled }: TwoFactorSetupModalProps) {
  const t = useTranslations('TwoFactorSetupModal');
  const [password, setPassword] = useState('');
  const [totpUri, setTotpUri] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [enabled, setEnabled] = useState(false);

  // Never keep the password or secret around once the dialog closes.
  useEffect(() => {
    if (!open) {
      setPassword('');
      setTotpUri('');
      setSecretKey('');
      setBackupCodes([]);
      setCode('');
      setCopied(false);
      setError(null);
      setEnabled(false);
    }
  }, [open]);

  useEffect(() => {
    if (!totpUri) {
      setQrDataUrl('');
      return;
    }
    const url = new URL(totpUri);
    const secret = url.searchParams.get('secret') || '';
    setSecretKey(secret);
    void QRCode.toDataURL(totpUri, { width: 320, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => {
        setQrDataUrl('');
      });
  }, [totpUri]);

  async function handleStartEnable(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await authClient.twoFactor.enable({ password });
      if (result.error) {
        setError(result.error.message || t('unableToInitialize2faSetup'));
        return;
      }
      if ('totpURI' in result.data) {
        setTotpUri(result.data.totpURI);
        setBackupCodes(result.data.backupCodes);
      }
    } catch {
      setError(t('unableToInitialize2faSetup'));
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
        setError(result.error.message || t('invalid6DigitCode'));
        return;
      }
      setEnabled(true);
      onEnabled();
    } catch {
      setError(t('verificationFailedPleaseRetry'));
    } finally {
      setLoading(false);
    }
  }

  async function handleCopySecret() {
    if (!secretKey) return;
    try {
      await navigator.clipboard.writeText(secretKey);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 1800);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[460px]">
        <DialogHeader className="mb-4 pr-8">
          <DialogTitle>
            {enabled ? t('twoFactorAuthenticationIsOn') : t('setUpTwoFactorAuthentication')}
          </DialogTitle>
          <DialogDescription>
            {enabled
              ? t('youWillBeAskedForA')
              : totpUri
                ? t('scanTheQrCodeWithYour')
                : t('protectYourAccountWithACode')}
          </DialogDescription>
        </DialogHeader>

        {enabled ? (
          <div className="space-y-4">
            <BackupCodes codes={backupCodes} />
            <Button
              className="w-full"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              {t('iveSavedMyCodes')}
            </Button>
          </div>
        ) : !totpUri ? (
          <form onSubmit={(e) => void handleStartEnable(e)} className="space-y-4">
            <div>
              <label htmlFor="tfa-password" className="mb-1.5 block text-xs font-medium">
                {t('confirmYourPasswordToGenerateA')}
              </label>
              <Input
                id="tfa-password"
                type="password"
                required
                autoComplete="current-password"
                placeholder={t('currentPassword')}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
              />
            </div>
            {error ? <FormMessage tone="error">{error}</FormMessage> : null}
            <Button type="submit" disabled={loading} className="w-full justify-center gap-2">
              <span>{loading ? t('generating') : t('continue')}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleVerifyTotp(e)} className="space-y-5">
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={t('totpQrCode')}
                  width={144}
                  height={144}
                  className="rounded-xl border border-[var(--color-border)] bg-white p-2"
                />
              ) : null}
              <div className="w-full flex-1 space-y-2">
                <p className="text-xs font-medium text-[var(--color-text)]">{t('secretKey')}</p>
                <div className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2">
                  <code className="flex-1 break-all font-mono text-xs text-[var(--color-text)]">
                    {secretKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopySecret()}
                    aria-label={t('copySecretKey')}
                    className="text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-[var(--color-success)]" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--color-text)]">
                {t('enterThe6DigitCodeTo')}
              </p>
              <OtpInput value={code} onChange={setCode} />
            </div>

            {error ? <FormMessage tone="error">{error}</FormMessage> : null}

            <Button
              type="submit"
              disabled={loading || !isCompleteOtp(code)}
              className="w-full justify-center gap-2"
            >
              <span>{loading ? t('verifying') : t('verifyEnable')}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
