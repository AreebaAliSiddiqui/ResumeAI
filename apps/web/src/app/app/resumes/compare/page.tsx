import * as React from 'react';
import type { Metadata } from 'next';

import { VersionCompare } from '@/components/versions/version-compare';

export const metadata: Metadata = { title: 'Compare versions' };

export default function VersionComparePage(): React.ReactElement {
  return (
    <React.Suspense>
      <VersionCompare />
    </React.Suspense>
  );
}
