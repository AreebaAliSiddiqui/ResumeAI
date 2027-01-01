import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { TermsContent } from '@/components/legal/terms-content';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppTerms');
  return {
    title: t('termsOfServiceDraft'),
    alternates: { canonical: '/terms' },
  };
}

/** The public page's content inside the workspace, so signed-in users keep their place. */
export default function AppTermsPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <TermsContent privacyHref="/app/privacy" />
    </div>
  );
}
