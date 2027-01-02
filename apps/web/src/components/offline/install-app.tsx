'use client';

import { useEffect, useState } from 'react';

/** Chromium sends this when the app can be installed. It is not part of the web standards yet. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

let waiting: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function change(next: InstallPromptEvent | null): void {
  waiting = next;
  for (const notify of listeners) notify();
}

// The event comes once, often before any component is ready for it.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    change(event as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => {
    change(null);
  });
}

/** Opens the browser's install dialog, or is null when the browser does not offer one. */
export function useInstallApp(): (() => void) | null {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);
  useEffect(() => {
    const update = (): void => {
      setEvent(waiting);
    };
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  if (!event) return null;
  return () => {
    // A prompt can only be used once.
    change(null);
    void event.prompt();
  };
}
