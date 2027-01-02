import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { HelpActions } from '@/components/help/help-actions';
import { HelpCentre } from '@/components/help/help-centre';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppHelp');
  return {
    title: t('helpCentre'),
    alternates: { canonical: '/help' },
  };
}

export default function AppHelpPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <HelpCentre basePath="/app/help">
        <HelpActions />
      </HelpCentre>
    </div>
  );
}
