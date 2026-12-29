import type { Metadata } from 'next';

import { TailorRunStart } from '@/components/tailor-run-start';

export const metadata: Metadata = { title: 'Tailor Runs' };

export default function TailorRunsPage() {
  return <TailorRunStart />;
}
