import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { BrandLogo } from '@resumeai/ui';
import { LandingFooter } from '@/components/landing-footer';
import { LegalHomeLink } from '@/components/legal/legal-home-link';
import { PrivacyContent } from '@/components/legal/privacy-content';
import { ThemeToggle } from '@/components/theme-toggle';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PagePrivacy');
  return {
    title: t('privacyPolicyDraft'),
    description: t('draftPrivacyPolicyForTailorDescribing'),
  };
}

export default function PrivacyPage(): React.ReactElement {
  const t = useTranslations('PagePrivacy');
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      <header className="sticky top-0 z-40 border-b border-[var(--color-border)]/70 bg-[var(--color-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <BrandLogo />
          </Link>
          <nav aria-label={t('legalNavigation')} className="flex items-center gap-5 text-sm">
            <LegalHomeLink />
            <Link
              href="/privacy"
              aria-current="page"
              className="font-semibold text-[var(--color-primary)]"
            >
              {t('privacy')}
            </Link>
            <Link
              href="/terms"
              className="text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
            >
              {t('terms')}
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-16"
      >
        <PrivacyContent />
      </main>

      <LandingFooter />
    </div>
  );
}
