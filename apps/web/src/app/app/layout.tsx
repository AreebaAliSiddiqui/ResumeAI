import type { ReactNode } from 'react';
import { useLocale } from 'next-intl';

import { AppShell } from '@/components/app-shell';
import { WorkspaceQueryProvider } from '@/components/providers';
import { clientMessages } from '@/i18n/client-messages';
import { I18nProvider } from '@/i18n/provider';

/** Holds the sidebar and top bar in place while only the page content changes. */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <I18nProvider locale={useLocale()} messages={clientMessages.workspace}>
      <WorkspaceQueryProvider>
        <AppShell>{children}</AppShell>
      </WorkspaceQueryProvider>
    </I18nProvider>
  );
}
