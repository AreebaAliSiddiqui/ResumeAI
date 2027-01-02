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
import { useEffect, useState } from 'react';

import { BackupCodes } from '@/components/backup-codes';
import { FormMessage } from '@/components/form-message';
import { authClient } from '@/lib/auth-client';

interface TwoFactorManageModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDisabled: () => void;
}

export function TwoFactorManageModal({
  open,
  onOpenChange,
  onDisabled,
}: TwoFactorManageModalProps) {
  const t = useTranslations('TwoFactorManageModal');
  const [password, setPassword] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'codes' | 'disable' | null>(null);

  useEffect(() => {
    if (!open) {
      setPassword('');
      setBackupCodes([]);
      setError(null);
    }
  }, [open]);

  async function handleNewCodes() {
    setError(null);
    setPending('codes');
    try {
      const result = await authClient.twoFactor.generateBackupCodes({ password });
      if (result.error) {
        setError(result.error.message || t('unableToCreateNewBackupCodes'));
        return;
      }
      setBackupCodes(result.data.backupCodes);
    } catch {
      setError(t('unableToCreateNewBackupCodes'));
    } finally {
      setPending(null);
    }
  }

  async function handleDisable() {
    setError(null);
    setPending('disable');
    try {
      const result = await authClient.twoFactor.disable({ password });
      if (result.error) {
        setError(result.error.message || t('unableToTurnOff2fa'));
        return;
      }
      onDisabled();
      onOpenChange(false);
    } catch {
      setError(t('unableToTurnOff2fa'));
    } finally {
      setPending(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[440px]">
        <DialogHeader className="mb-4 pr-8">
          <DialogTitle>{t('manageTwoFactorAuthentication')}</DialogTitle>
          <DialogDescription>
            {backupCodes.length > 0
              ? t('yourPreviousBackupCodesNoLonger')
              : t('confirmYourPasswordToReplaceYour')}
          </DialogDescription>
        </DialogHeader>

        {backupCodes.length > 0 ? (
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
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="tfa-manage-password" className="mb-1.5 block text-xs font-medium">
                {t('currentPassword')}
              </label>
              <Input
                id="tfa-manage-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
              />
            </div>
            {error ? <FormMessage tone="error">{error}</FormMessage> : null}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                variant="outline"
                size="sm"
                loading={pending === 'codes'}
                disabled={!password || pending !== null}
                onClick={() => void handleNewCodes()}
              >
                {t('newBackupCodes')}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                loading={pending === 'disable'}
                disabled={!password || pending !== null}
                onClick={() => void handleDisable()}
              >
                {t('turnOff2fa')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
