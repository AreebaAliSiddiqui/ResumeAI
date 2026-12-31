import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { WorkspaceQueryProvider } from '@/components/providers';

/** Holds the sidebar and top bar in place while only the page content changes. */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceQueryProvider>
      <AppShell>{children}</AppShell>
    </WorkspaceQueryProvider>
  );
}
