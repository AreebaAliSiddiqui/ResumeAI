import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BrandLogo } from '@resumeai/ui';
import { LandingFooter } from '@/components/landing-footer';
import { LegalHomeLink } from '@/components/legal/legal-home-link';
import { TermsContent } from '@/components/legal/terms-content';
import { ThemeToggle } from '@/components/theme-toggle';

export const metadata: Metadata = {
  title: 'Terms of Service (Draft)',
  description: 'Draft terms of service for Tailor.',
};

export default function TermsPage(): React.ReactElement {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      <header className="sticky top-0 z-40 border-b border-[var(--color-border)]/70 bg-[var(--color-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <BrandLogo />
          </Link>
          <nav aria-label="Legal navigation" className="flex items-center gap-5 text-sm">
            <LegalHomeLink />
            <Link
              href="/privacy"
              className="text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              aria-current="page"
              className="font-semibold text-[var(--color-primary)]"
            >
              Terms
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-16"
      >
        <TermsContent />
      </main>

      <LandingFooter />
    </div>
  );
}
