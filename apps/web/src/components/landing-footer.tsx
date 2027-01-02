import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Mail } from 'lucide-react';
import { BrandLogo } from '@resumeai/ui/brand-logo';

import { SUPPORT_EMAIL } from '@/lib/support';

export function LandingFooter(): React.ReactElement {
  const t = useTranslations('LandingFooter');
  return (
    <footer className="bg-[var(--color-forest)] text-[var(--color-forest-text)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div>
          <Link href="/" className="inline-flex">
            <BrandLogo tone="light" />
          </Link>
          <p className="mt-2.5 text-sm text-[var(--color-forest-text-muted)]">
            {t('workSmarterWorkBetter')}
          </p>
        </div>

        <nav
          aria-label={t('footer')}
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-[var(--color-forest-text-muted)]"
        >
          <a href="#features" className="transition-colors hover:text-[var(--color-forest-text)]">
            {t('features')}
          </a>
          <Link href="/help" className="transition-colors hover:text-[var(--color-forest-text)]">
            {t('help')}
          </Link>
          <Link href="/privacy" className="transition-colors hover:text-[var(--color-forest-text)]">
            {t('privacy')}
          </Link>
          <Link href="/terms" className="transition-colors hover:text-[var(--color-forest-text)]">
            {t('terms')}
          </Link>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="transition-colors hover:text-[var(--color-forest-text)]"
          >
            {t('contact')}
          </a>
        </nav>

        <div className="flex items-center gap-3">
          <a
            href="https://github.com/AreebaAliSiddiqui/ResumeAI"
            aria-label={t('tailorOnGithub')}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-[var(--color-forest-text-muted)] transition-colors hover:border-white/50 hover:text-white"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.58 2 12.22c0 4.5 2.87 8.32 6.84 9.67.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.72-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.62.07-.62 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.35 1.12 2.92.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.31.1-2.73 0 0 .84-.28 2.75 1.05a9.33 9.33 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.47.1 2.73.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.38-.01 2.48-.01 2.82 0 .27.18.6.69.49A10.22 10.22 0 0 0 22 12.22C22 6.58 17.52 2 12 2Z" />
            </svg>
          </a>
          <a
            href="#features"
            aria-label={t('tailorOnX')}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-[var(--color-forest-text-muted)] transition-colors hover:border-white/50 hover:text-white"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z" />
            </svg>
          </a>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            aria-label={t('emailTailor')}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-[var(--color-forest-text-muted)] transition-colors hover:border-white/50 hover:text-white"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
