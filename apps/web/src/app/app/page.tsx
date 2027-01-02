import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { Button } from '@resumeai/ui';

import { DashboardOverview } from '@/components/dashboard/overview';
import { GettingStarted } from '@/components/onboarding/getting-started';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageApp');
  return { title: t('dashboard'), description: t('yourResumesJobsAndApplications') };
}

export default function AppDashboardPage(): React.ReactElement {
  const t = useTranslations('PageApp');
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">
            {t('welcomeBack')}
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {t('yourResumesJobsAndApplications')}
          </p>
        </div>
        <Button asChild className="w-full sm:w-auto">
          <Link href="/app/tailor">{t('quickTailor')}</Link>
        </Button>
      </div>

      <GettingStarted />
      <DashboardOverview />
    </div>
  );
}
