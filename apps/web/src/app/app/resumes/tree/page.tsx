import * as React from 'react';
import type { Metadata } from 'next';

import { VersionTree } from '@/components/versions/version-tree';

export const metadata: Metadata = { title: 'Version tree' };

export default function VersionTreePage(): React.ReactElement {
  return (
    <React.Suspense>
      <VersionTree />
    </React.Suspense>
  );
}
