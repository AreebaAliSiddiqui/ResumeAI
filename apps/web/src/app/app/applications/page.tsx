import * as React from 'react';
import type { Metadata } from 'next';

import { ApplicationTracker } from '@/components/applications/tracker';

export const metadata: Metadata = { title: 'Applications' };

export default function ApplicationsPage(): React.ReactElement {
  return (
    <React.Suspense>
      <ApplicationTracker />
    </React.Suspense>
  );
}
