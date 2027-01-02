'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { WifiOff } from 'lucide-react';

import { authClient } from '@/lib/auth-client';
import { clearOfflineResumes } from '@/lib/offline-resumes';
import { listResumes } from '@/lib/resumes-api';

import { useOnline } from './use-online';

/** Keeps the resumes on this device up to date, and says so when the connection is lost. */
export function OfflineSync(): React.ReactElement {
  const t = useTranslations('OfflineOfflineSync');
  const online = useOnline();
  const { data, error, isPending } = authClient.useSession();
  const userId = data?.user.id;
  // Without a connection the session is unknown, which is not the same as signed out.
  const signedOut = !isPending && !error && !userId;

  useEffect(() => {
    if (signedOut && online) void clearOfflineResumes();
  }, [signedOut, online]);

  useEffect(() => {
    if (!userId || !online) return;
    // Loading the list saves it. It can wait until the page has loaded its own data.
    const timer = window.setTimeout(() => {
      listResumes().catch(() => undefined);
    }, 3000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [userId, online]);

  return (
    <div role="status">
      {online ? null : (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[var(--color-border)] bg-[var(--color-warning-soft)] px-4 py-2 text-sm text-[var(--color-text)]">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('offline')}</span>
          {/* A full page load, which the service worker answers. */}
          <a
            href="/offline"
            className="py-0.5 font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]"
          >
            {t('openSaved')}
          </a>
        </div>
      )}
    </div>
  );
}
