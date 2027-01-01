'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, TriangleAlert, X } from 'lucide-react';
import { cn } from '@resumeai/ui';

import { getAnnouncement } from '@/lib/onboarding-api';

const STORAGE_KEY = 'tailor-closed-announcement';
export const ANNOUNCEMENT_KEY = ['announcement'];

export function AnnouncementBanner(): React.ReactElement | null {
  const t = useTranslations('OnboardingAnnouncementBanner');
  const { data } = useQuery({
    queryKey: ANNOUNCEMENT_KEY,
    queryFn: getAnnouncement,
    refetchInterval: 5 * 60_000,
  });
  const [closed, setClosed] = React.useState<string | null>(null);
  React.useEffect(() => {
    setClosed(window.localStorage.getItem(STORAGE_KEY));
  }, []);

  if (!data?.message || data.id === closed) return null;
  const isWarning = data.tone === 'warning';
  const Icon = isWarning ? TriangleAlert : Megaphone;
  return (
    <section
      aria-label={t('announcement')}
      className={cn(
        'flex items-start gap-3 border-b border-[var(--color-border)] px-4 py-2.5 text-sm text-[var(--color-text)] sm:px-6',
        isWarning ? 'bg-[var(--color-warning-soft)]' : 'bg-[var(--color-sage-soft)]',
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">{data.message}</p>
      <button
        type="button"
        aria-label={t('closeAnnouncement')}
        onClick={() => {
          setClosed(data.id);
          try {
            window.localStorage.setItem(STORAGE_KEY, data.id);
          } catch {
            // Without storage it comes back on the next visit.
          }
        }}
        className="-m-1 cursor-pointer rounded-[var(--radius-sm)] p-1 focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
}
