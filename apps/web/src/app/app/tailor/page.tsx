import type { Metadata } from 'next';
import { Suspense } from 'react';

import { getTranslations } from 'next-intl/server';
import { QuickTailor } from '@/components/quick-tailor';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppTailor');
  return { title: t('quickTailor') };
}

export default function QuickTailorPage() {
  return (
    <Suspense>
      <QuickTailor />
    </Suspense>
  );
}
