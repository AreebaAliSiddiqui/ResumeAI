import * as React from 'react';
import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { ApplicationTracker } from '@/components/applications/tracker';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppApplications');
  return { title: t('applications') };
}

export default function ApplicationsPage(): React.ReactElement {
  return (
    <React.Suspense>
      <ApplicationTracker />
    </React.Suspense>
  );
}
