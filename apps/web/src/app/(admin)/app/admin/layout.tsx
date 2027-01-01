import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { WorkspaceQueryProvider } from '@/components/providers';

export const metadata: Metadata = { title: 'Admin console', robots: { index: false } };

/**
 * The console has its own route group, as the loading screen of the workspace would be sent with
 * status 200 before the page can answer with 403.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceQueryProvider>
      <AppShell>{children}</AppShell>
    </WorkspaceQueryProvider>
  );
}
