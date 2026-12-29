import type { Metadata } from 'next';

import { FactBank } from '@/components/fact-bank';

export const metadata: Metadata = { title: 'Fact Bank' };

export default function FactsPage(): React.ReactElement {
  return <FactBank />;
}
