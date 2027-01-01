'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { cn } from '@resumeai/ui';

import { ADMIN_SECTIONS, adminHref, type AdminSection } from '@/lib/admin';
import { JobQueue, Overview, Providers } from './health';
import { AbuseFlags, AuditLog, FeedbackInbox, Users } from './people';
import { AnnouncementEditor, FeatureFlags } from './release';

const CONTENT: Record<AdminSection, React.ComponentType> = {
  overview: Overview,
  users: Users,
  providers: Providers,
  queue: JobQueue,
  abuse: AbuseFlags,
  features: FeatureFlags,
  announcement: AnnouncementEditor,
  feedback: FeedbackInbox,
  audit: AuditLog,
};

export function AdminConsole({ section }: { section: AdminSection }): React.ReactElement {
  const t = useTranslations('AdminConsole');
  const Content = CONTENT[section];
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">
        {t('adminConsole')}
      </h1>
      <nav aria-label={t('adminSections')}>
        <ul className="flex flex-wrap gap-1.5">
          {ADMIN_SECTIONS.map(({ slug, label }) => (
            <li key={slug}>
              <Link
                href={adminHref(slug)}
                aria-current={slug === section ? 'page' : undefined}
                className={cn(
                  'block rounded-[var(--radius-full)] px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]',
                  slug === section
                    ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                    : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]',
                )}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Content />
    </div>
  );
}
