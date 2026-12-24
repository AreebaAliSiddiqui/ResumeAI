import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';

/** Holds the sidebar and top bar in place while only the page content changes. */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
