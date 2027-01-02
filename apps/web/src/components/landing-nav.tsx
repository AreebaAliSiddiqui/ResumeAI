'use client';

import * as React from 'react';
import Link from 'next/link';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '@resumeai/ui/brand-logo';
import { Button } from '@resumeai/ui/button';
import { ThemeToggle } from './theme-toggle';

const navLinks = [
  {
    href: '#features',
    get label() {
      return translate('LandingNav.features');
    },
  },
  {
    href: '#how-it-works',
    get label() {
      return translate('LandingNav.howItWorks');
    },
  },
  {
    href: '#faq',
    get label() {
      return translate('LandingNav.faq');
    },
  },
];

export function LandingNav(): React.ReactElement {
  const t = useTranslations('LandingNav');
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)]/70 bg-[var(--color-bg)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus-ring)]"
        >
          <BrandLogo />
        </Link>

        <nav aria-label={t('primary')} className="hidden items-center gap-7 md:flex">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text)]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href="/sign-in">{t('signIn')}</Link>
          </Button>
          <Button asChild size="sm" className="hidden sm:inline-flex">
            <Link href="/sign-up">{t('getStartedFree')}</Link>
          </Button>

          {/* Lightweight accessible mobile drawer (no Radix Dialog bundle on landing page) */}
          <button
            type="button"
            aria-label={open ? t('closeNavigationMenu') : t('openNavigationMenu')}
            aria-expanded={open}
            aria-controls="mobile-nav-drawer"
            onClick={() => {
              setOpen((prev) => !prev);
            }}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] md:hidden"
          >
            {open ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {open ? (
        <nav
          id="mobile-nav-drawer"
          aria-label={t('mobile')}
          className="border-t border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4 shadow-[var(--shadow-md)] md:hidden"
        >
          <div className="flex flex-col gap-2">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => {
                  setOpen(false);
                }}
                className="rounded-[var(--radius-sm)] px-3 py-2 text-base font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-2)]"
              >
                {link.label}
              </a>
            ))}
            <Button asChild variant="outline" className="mt-2 w-full">
              <Link href="/sign-in">{t('signIn')}</Link>
            </Button>
            <Button asChild className="w-full">
              <Link href="/sign-up">{t('getStartedFree')}</Link>
            </Button>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
