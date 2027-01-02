import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { BrandLogo } from '@resumeai/ui';

import { ThemeToggle } from '@/components/theme-toggle';
import { UnsubscribeForm } from '@/components/unsubscribe-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageUnsubscribe');
  return {
    title: t('unsubscribe'),
    robots: { index: false },
    // The address contains the token of the user.
    referrer: 'no-referrer',
  };
}

export default function UnsubscribePage(): React.ReactElement {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/">
          <BrandLogo />
        </Link>
        <ThemeToggle />
      </header>
      <main id="main-content" className="flex flex-1 items-center justify-center px-4 pb-28">
        <React.Suspense>
          <UnsubscribeForm />
        </React.Suspense>
      </main>
    </div>
  );
}
