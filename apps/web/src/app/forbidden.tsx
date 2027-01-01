import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';
import { BrandLogo, Button } from '@resumeai/ui';

import { ThemeToggle } from '@/components/theme-toggle';

export default function ForbiddenPage() {
  const t = useTranslations('PageForbidden');
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      {/* Next.js does not use the metadata of this page. */}
      <title>{t('noAccessTailor')}</title>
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
          {t('youDoNotHaveAccess')}
        </h1>
        <p className="mt-2 max-w-md text-sm text-[var(--color-text-secondary)] sm:text-base">
          {t('thisPageIsForAdminsIf')}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild>
            <Link href="/app">{t('goToDashboard')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/sign-in">{t('signIn')}</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
