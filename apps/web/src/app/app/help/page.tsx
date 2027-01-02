import type { Metadata } from 'next';

import { HelpActions } from '@/components/help/help-actions';
import { HelpCentre } from '@/components/help/help-centre';

export const metadata: Metadata = {
  title: 'Help centre',
  alternates: { canonical: '/help' },
};

export default function AppHelpPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <HelpCentre basePath="/app/help">
        <HelpActions />
      </HelpCentre>
    </div>
  );
}
