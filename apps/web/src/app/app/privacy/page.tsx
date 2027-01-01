import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { PrivacyContent } from '@/components/legal/privacy-content';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppPrivacy');
  return {
    title: t('privacyPolicyDraft'),
    alternates: { canonical: '/privacy' },
  };
}

/** The public page's content inside the workspace, so signed-in users keep their place. */
export default function AppPrivacyPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <PrivacyContent />
    </div>
  );
}
