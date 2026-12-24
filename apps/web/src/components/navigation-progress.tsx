'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

const START_EVENT = 'tailor:navigation-start';
const FINISH_MS = 300;
/** Hides the bar if a navigation is cancelled or ends on the same page. */
const GIVE_UP_MS = 15_000;

/** Shows the bar for navigations started in code, such as `router.push`. */
export function startNavigationProgress(): void {
  window.dispatchEvent(new Event(START_EVENT));
}

function leavesCurrentPage(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link?.href || link.hasAttribute('download') || (link.target && link.target !== '_self')) {
    return false;
  }
  const url = new URL(link.href);
  const { origin, pathname, search } = window.location;
  return url.origin === origin && url.pathname + url.search !== pathname + search;
}

export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [phase, setPhase] = useState<'idle' | 'loading' | 'done'>('idle');

  useEffect(() => {
    const start = () => {
      setPhase('loading');
    };
    const onClick = (event: MouseEvent) => {
      if (leavesCurrentPage(event)) {
        start();
      }
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener(START_EVENT, start);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener(START_EVENT, start);
    };
  }, []);

  useEffect(() => {
    setPhase((current) => (current === 'loading' ? 'done' : current));
  }, [pathname, search]);

  useEffect(() => {
    if (phase === 'idle') {
      return;
    }
    const timer = setTimeout(
      () => {
        setPhase('idle');
      },
      phase === 'done' ? FINISH_MS : GIVE_UP_MS,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [phase]);

  return phase === 'idle' ? null : (
    <div aria-hidden="true" className="nav-progress" data-phase={phase} />
  );
}
