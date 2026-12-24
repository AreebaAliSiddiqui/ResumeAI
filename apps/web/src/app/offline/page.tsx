import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { WifiOff } from 'lucide-react';
import { BrandLogo, Button } from '@resumeai/ui';
import { LandscapeSilhouette } from '@/components/illustrations';
import { ThemeToggle } from '@/components/theme-toggle';

export const metadata: Metadata = {
  title: 'Offline',
  description: 'Check your internet connection and try again.',
};

export default function OfflinePage(): React.ReactElement {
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
          You&apos;re Offline
        </h1>
        <p className="mt-2 max-w-md text-sm text-[var(--color-text-secondary)] sm:text-base">
          Check your internet connection and try again later.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild>
            <Link href="/offline">Try Again</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">Go Home</Link>
          </Button>
        </div>
      </main>

      <LandscapeSilhouette className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full" />
    </div>
  );
}
