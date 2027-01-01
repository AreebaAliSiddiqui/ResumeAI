import type { Metadata } from 'next';

import { HelpCentre } from '@/components/help/help-centre';

export const metadata: Metadata = {
  title: 'Help centre',
  description: 'Guides for every feature of Tailor, and answers to common questions.',
  alternates: { canonical: '/help' },
};

export default function HelpPage() {
  return <HelpCentre basePath="/help" />;
}
