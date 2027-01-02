'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@resumeai/ui';
import * as React from 'react';

import { FormMessage } from '@/components/form-message';
import { createExtensionCode } from '@/lib/extension-api';
import { ResumeApiError } from '@/lib/resumes-api';

interface ConnectExtensionProps {
  state: string;
  challenge: string;
  email: string;
}

export function ConnectExtension({
  state,
  challenge,
  email,
}: ConnectExtensionProps): React.ReactElement {
  const t = useTranslations('ConnectExtension');
  const [status, setStatus] = React.useState<'idle' | 'connecting' | 'connected'>('idle');
  const [error, setError] = React.useState<string | null>(null);

  async function connect(): Promise<void> {
    setStatus('connecting');
    setError(null);
    try {
      const code = await createExtensionCode(challenge);
      // The extension reads the code here. A fragment is never sent to a server.
      window.location.replace(`#${new URLSearchParams({ state, code }).toString()}`);
      setStatus('connected');
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('couldNotConnectTryAgain'));
      setStatus('idle');
    }
  }

  return (
    <div className="space-y-6 text-center">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
          {t('connectFirefox')}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
          {t.rich('letTheTailorExtensionInThis', {
            span: (chunks) => (
              <span className="font-medium text-[var(--color-text)]">{chunks}</span>
            ),
            email,
          })}
        </p>
      </div>
      <p className="text-sm text-[var(--color-text-secondary)]">{t('itCanOnlyAddJobsIt')}</p>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {status === 'connected' ? (
        <FormMessage tone="success">{t('connectedYourJobIsBeingSaved')}</FormMessage>
      ) : (
        <Button className="w-full" loading={status === 'connecting'} onClick={() => void connect()}>
          {t('connectFirefox')}
        </Button>
      )}
    </div>
  );
}
