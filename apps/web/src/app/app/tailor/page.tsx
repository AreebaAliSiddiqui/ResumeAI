import type { Metadata } from 'next';
import { Suspense } from 'react';

import { QuickTailor } from '@/components/quick-tailor';

export const metadata: Metadata = { title: 'Quick Tailor' };

export default function QuickTailorPage() {
  return (
    <Suspense>
      <QuickTailor />
    </Suspense>
  );
}
