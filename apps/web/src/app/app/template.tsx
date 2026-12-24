import type { ReactNode } from 'react';

/** Remounts on every navigation, which replays the entrance animation. */
export default function WorkspaceTemplate({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
