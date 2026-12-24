import * as React from 'react';
import Link from 'next/link';
import { Compass } from 'lucide-react';
import { BrandLogo, Button } from '@resumeai/ui';
import { LandscapeSilhouette } from '@/components/illustrations';
import { ThemeToggle } from '@/components/theme-toggle';

export default function NotFoundPage(): React.ReactElement {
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
        <div
          aria-hidden="true"
          className="flex items-center gap-2 text-7xl font-extrabold tracking-tight text-[var(--color-primary)] sm:text-8xl"
        >
          <span>4</span>
          <Compass className="h-16 w-16 stroke-[2.2] sm:h-20 sm:w-20" />
          <span>4</span>
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-[var(--color-text)]">
          Page Not Found
        </h1>
        <p className="mt-2 max-w-md text-sm text-[var(--color-text-secondary)] sm:text-base">
          The page you&apos;re looking for might have been moved, deleted, or never existed.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild>
            <Link href="/app">Go to Dashboard</Link>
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
