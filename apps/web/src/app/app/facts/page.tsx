import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { FactBank } from '@/components/fact-bank';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppFacts');
  return { title: t('factBank') };
}

export default function FactsPage(): React.ReactElement {
  return <FactBank />;
}
