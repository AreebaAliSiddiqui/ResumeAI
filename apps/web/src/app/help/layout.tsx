import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandLogo } from '@resumeai/ui';

import { LandingFooter } from '@/components/landing-footer';
import { ThemeToggle } from '@/components/theme-toggle';

export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      <header className="sticky top-0 z-40 border-b border-[var(--color-border)]/70 bg-[var(--color-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <BrandLogo />
          </Link>
          <nav aria-label="Help navigation" className="flex items-center gap-5 text-sm">
            <Link href="/help" className="font-semibold text-[var(--color-primary)]">
              Help
            </Link>
            <Link
              href="/app"
              className="text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
            >
              Open app
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <main
        id="main-content"
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-16"
      >
        {children}
      </main>
      <LandingFooter />
    </div>
  );
}
