import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { HelpCentre } from '@/components/help/help-centre';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageHelp');
  return {
    title: t('helpCentre'),
    description: t('guidesForEveryFeatureOfTailor'),
    alternates: { canonical: '/help' },
  };
}

export default function HelpPage() {
  return <HelpCentre basePath="/help" />;
}
