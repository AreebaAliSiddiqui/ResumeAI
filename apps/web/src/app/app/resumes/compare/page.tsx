import * as React from 'react';
import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { VersionCompare } from '@/components/versions/version-compare';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppResumesCompare');
  return { title: t('compareVersions') };
}

export default function VersionComparePage(): React.ReactElement {
  return (
    <React.Suspense>
      <VersionCompare />
    </React.Suspense>
  );
}
