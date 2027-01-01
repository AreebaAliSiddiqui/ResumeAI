import Link from 'next/link';
import { Lock } from 'lucide-react';
import { BrandLogo, Button } from '@resumeai/ui';

import { ThemeToggle } from '@/components/theme-toggle';

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      {/* Next.js does not use the metadata of this page. */}
      <title>No access · Tailor</title>
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/">
          <BrandLogo />
        </Link>
        <ThemeToggle />
      </header>
      <main
        id="main-content"
        className="flex flex-1 flex-col items-center justify-center px-4 pb-28 text-center"
      >
        <Lock className="h-12 w-12 text-[var(--color-primary)]" aria-hidden="true" />
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-[var(--color-text)]">
          You do not have access
        </h1>
        <p className="mt-2 max-w-md text-sm text-[var(--color-text-secondary)] sm:text-base">
          This page is for admins. If you are one, sign in with that account.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild>
            <Link href="/app">Go to Dashboard</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/sign-in">Sign In</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
