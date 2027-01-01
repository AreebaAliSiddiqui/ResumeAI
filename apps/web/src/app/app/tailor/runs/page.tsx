import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { TailorRunStart } from '@/components/tailor-run-start';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppTailorRuns');
  return { title: t('tailorRuns') };
}

export default function TailorRunsPage() {
  return <TailorRunStart />;
}
