'use client';

import Link from 'next/link';

import { useTranslations } from 'next-intl';
import { authClient } from '@/lib/auth-client';

/** Takes signed-in visitors back to their workspace, and everyone else to the landing page. */
export function LegalHomeLink() {
  const t = useTranslations('LegalLegalHomeLink');
  const signedIn = Boolean(authClient.useSession().data);

  return (
    <Link
      href={signedIn ? '/app' : '/'}
      className="text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
    >
      {signedIn ? t('dashboard') : t('home')}
    </Link>
  );
}
