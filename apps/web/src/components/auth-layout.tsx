'use client';

import { useTranslations } from 'next-intl';
import { BrandLogo } from '@resumeai/ui';
import { Moon, Sun } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { useTheme } from '@/components/providers';

interface AuthLayoutProps {
  children: ReactNode;
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const t = useTranslations('AuthLayout');
  const { theme, toggleTheme } = useTheme();

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="relative flex min-h-screen flex-col items-center justify-center bg-[var(--color-bg)] px-4 py-10 text-[var(--color-text)]"
    >
      <div className="page-enter w-full max-w-[440px] rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
          >
            <BrandLogo />
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('switchToLightMode') : t('switchToDarkMode')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-secondary)] transition hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
        {children}
      </div>
    </main>
  );
}
