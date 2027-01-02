import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { useLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { AppShell } from '@/components/app-shell';
import { WorkspaceQueryProvider } from '@/components/providers';
import { clientMessages } from '@/i18n/client-messages';
import { I18nProvider } from '@/i18n/provider';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAdminAppAdminLayout');
  return { title: t('adminConsole'), robots: { index: false } };
}

/**
 * The console has its own route group, as the loading screen of the workspace would be sent with
 * status 200 before the page can answer with 403.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <I18nProvider locale={useLocale()} messages={clientMessages.workspace}>
      <WorkspaceQueryProvider>
        <AppShell>{children}</AppShell>
      </WorkspaceQueryProvider>
    </I18nProvider>
  );
}
