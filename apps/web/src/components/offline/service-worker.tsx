'use client';

import { useEffect } from 'react';

/** Registers the service worker, which opens the offline page when there is no connection. */
export function ServiceWorker(): null {
  useEffect(() => {
    // In development the files change all the time, and a saved page would hide that.
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const register = (): void => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((registration) => registration.active?.postMessage('refresh'))
        .catch(() => undefined);
    };
    // After the page itself, which matters more.
    if (document.readyState === 'complete') {
      register();
      return;
    }
    window.addEventListener('load', register, { once: true });
    return () => {
      window.removeEventListener('load', register);
    };
  }, []);
  return null;
}
