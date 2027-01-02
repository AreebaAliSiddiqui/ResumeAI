import * as React from 'react';
import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { VersionTree } from '@/components/versions/version-tree';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppResumesTree');
  return { title: t('versionTree') };
}

export default function VersionTreePage(): React.ReactElement {
  return (
    <React.Suspense>
      <VersionTree />
    </React.Suspense>
  );
}
