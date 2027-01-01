import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { WifiOff } from 'lucide-react';
import { BrandLogo } from '@resumeai/ui';
import { LandscapeSilhouette } from '@/components/illustrations';
import { OfflineLibraryView } from '@/components/offline/offline-library';
import { ThemeToggle } from '@/components/theme-toggle';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageOffline');
  return {
    title: t('offline'),
    description: t('checkYourInternetConnectionAndTry'),
  };
}

export default function OfflinePage(): React.ReactElement {
  const t = useTranslations('PageOffline');
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[var(--color-bg)]">
      <header className="relative z-10 mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/">
          <BrandLogo />
        </Link>
        <ThemeToggle />
      </header>

      <main
        id="main-content"
        className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-28 text-center"
      >
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[var(--color-sage-soft)] text-[var(--color-primary)]">
          <WifiOff className="h-12 w-12" aria-hidden="true" />
        </div>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-[var(--color-text)]">
          {t('youreOffline')}
        </h1>
        <p className="mt-2 max-w-md text-sm text-[var(--color-text-secondary)] sm:text-base">
          {t('checkYourInternetConnectionAndTry2')}
        </p>
        <div className="mt-8 flex w-full justify-center">
          <OfflineLibraryView />
        </div>
      </main>

      <LandscapeSilhouette className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full" />
    </div>
  );
}
