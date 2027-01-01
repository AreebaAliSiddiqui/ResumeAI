'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@resumeai/ui';
import { Puzzle } from 'lucide-react';
import * as React from 'react';

import { FormMessage } from '@/components/form-message';
import {
  listExtensionConnections,
  revokeExtensionConnection,
  type ExtensionConnection,
} from '@/lib/extension-api';
import { ResumeApiError } from '@/lib/resumes-api';

export function ExtensionConnections(): React.ReactElement {
  const t = useTranslations('ExtensionConnections');
  const [connections, setConnections] = React.useState<ExtensionConnection[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<string | null>(null);

  const load = React.useCallback(async (): Promise<void> => {
    try {
      setConnections(await listExtensionConnections());
      setError(null);
    } catch {
      setError(t('unableToLoadYourConnectedBrowsers'));
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function revoke(id: string): Promise<void> {
    setPending(id);
    try {
      await revokeExtensionConnection(id);
      await load();
    } catch (err: unknown) {
      // Already gone, for example disconnected in the extension.
      if (err instanceof ResumeApiError && err.status === 404) await load();
      else setError(t('unableToDisconnectThatBrowser'));
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
      <div className="mb-1 flex items-center gap-2">
        <Puzzle className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
        <h2 className="text-base font-semibold">{t('firefoxExtension')}</h2>
      </div>
      <p className="mb-4 text-xs text-[var(--color-text-secondary)]">
        {t('connectedBrowsersCanAddJobsTo')}
      </p>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {connections === null ? (
        error ? null : (
          <p role="status" className="text-xs text-[var(--color-text-secondary)]">
            {t('loadingConnectedBrowsers')}
          </p>
        )
      ) : connections.length === 0 ? (
        <p className="text-xs text-[var(--color-text-secondary)]">{t('noBrowserIsConnected')}</p>
      ) : (
        <ul className="divide-y divide-[var(--color-border)]">
          {connections.map((item) => {
            const connected = new Date(item.created_at).toLocaleString();
            return (
              <li key={item.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{t('connectedConnected', { connected })}</p>
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    {t('endsValue', { value: new Date(item.expires_at).toLocaleString() })}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  loading={pending === item.id}
                  aria-label={t('disconnectTheBrowserConnectedConnected', { connected })}
                  onClick={() => void revoke(item.id)}
                >
                  {t('disconnect')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
