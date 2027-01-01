'use client';

import { useTranslations } from 'next-intl';
import { Badge, Button } from '@resumeai/ui';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { FormMessage } from '@/components/form-message';
import { authClient } from '@/lib/auth-client';
import { describeAuthError } from '@/lib/auth-errors';

export interface LinkedAccount {
  id: string;
  providerId: string;
}

interface LinkedSignInsProps {
  /** Null while loading. */
  accounts: LinkedAccount[] | null;
  onChange: () => Promise<void>;
}

const PROVIDERS = [
  { id: 'google', label: 'Google' },
  { id: 'github', label: 'GitHub' },
] as const;

export function LinkedSignIns({ accounts, onChange }: LinkedSignInsProps) {
  const t = useTranslations('LinkedSignIns');
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(() =>
    describeAuthError(searchParams.get('error')),
  );
  const [pending, setPending] = useState<string | null>(null);

  async function handleConnect(provider: 'google' | 'github') {
    setError(null);
    setPending(provider);
    const res = await authClient.linkSocial({
      provider,
      callbackURL: '/app/settings?tab=linked',
      errorCallbackURL: '/app/settings?tab=linked',
    });
    if (res.error) {
      setError(res.error.message || t('unableToConnectThatProvider'));
      setPending(null);
    }
  }

  async function handleDisconnect(account: LinkedAccount) {
    setError(null);
    setPending(account.providerId);
    const res = await authClient.unlinkAccount({ accountId: account.id });
    if (res.error) {
      setError(res.error.message || t('unableToDisconnectThatProvider'));
    } else {
      await onChange();
    }
    setPending(null);
  }

  return (
    <div className="space-y-3">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {PROVIDERS.map(({ id, label }) => {
          const account = accounts?.find((item) => item.providerId === id);
          return (
            <div
              key={id}
              className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] p-4"
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                {label}
                {account ? <Badge variant="success">{t('connected')}</Badge> : null}
              </span>
              <Button
                variant="outline"
                size="sm"
                loading={pending === id}
                disabled={accounts === null || pending !== null}
                aria-label={`${account ? t('disconnect') : t('connect')} ${label}`}
                onClick={() => void (account ? handleDisconnect(account) : handleConnect(id))}
              >
                {account ? t('disconnect') : t('connect')}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
