'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { RefreshCw } from 'lucide-react';
import { BrandLogo, Button } from '@resumeai/ui';
import { RobotIllustration } from '@/components/illustrations';
import { ThemeToggle } from '@/components/theme-toggle';

export default function ErrorPage({ reset }: { reset: () => void }): React.ReactElement {
  const t = useTranslations('PageError');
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
        className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-10 px-4 py-12 md:flex-row md:justify-between"
      >
        <div className="max-w-md text-center md:text-left">
          <p className="text-7xl font-extrabold tracking-tight text-[var(--color-text)] sm:text-8xl">
            500
          </p>
          <h1 className="mt-2 text-3xl font-bold text-[var(--color-text)]">{t('serverError')}</h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)] sm:text-base">
            {t('somethingWentWrongOnOurEnd')}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 md:justify-start">
            <Button onClick={reset}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t('tryAgain')}
            </Button>
            <Button asChild variant="outline">
              <Link href="/">{t('goHome')}</Link>
            </Button>
          </div>
        </div>

        <div className="w-60 sm:w-72">
          <RobotIllustration mood="sad" className="h-auto w-full" />
        </div>
      </main>
    </div>
  );
}
