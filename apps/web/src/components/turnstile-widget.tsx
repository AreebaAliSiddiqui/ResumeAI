'use client';

import { useEffect, useRef, useState } from 'react';

import { useTranslations } from 'next-intl';
import { useTheme } from '@/components/providers';

interface TurnstileOptions {
  sitekey: string;
  callback: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'normal' | 'compact' | 'flexible';
}

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: TurnstileOptions) => string;
      remove: (widgetId: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  onTokenChange: (token: string) => void;
  /** Tokens work once: change this after each attempt to request a new one. */
  attempt?: number;
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '1x00000000000000000000AA';
const FLEXIBLE_MIN_WIDTH = 300;
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise: Promise<void> | null = null;

/** Loads the script once. `next/script` drops onReady when a second widget mounts mid-load. */
function loadTurnstile(): Promise<void> {
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      resolve();
    };
    script.onerror = () => {
      script.remove();
      scriptPromise = null;
      // eslint-disable-next-line local/no-hardcoded-ui-text -- never shown
      reject(new Error('Turnstile failed to load.'));
    };
    document.head.append(script);
  });
  return scriptPromise;
}

export function TurnstileWidget({ onTokenChange, attempt = 0 }: TurnstileWidgetProps) {
  const t = useTranslations('TurnstileWidget');
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadTurnstile()
      .then(() => {
        if (active) setReady(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const turnstile = window.turnstile;
    if (!ready || !container || !turnstile) {
      return;
    }
    onTokenChange('');
    const widgetId = turnstile.render(container, {
      sitekey: SITE_KEY,
      theme,
      size: container.clientWidth < FLEXIBLE_MIN_WIDTH ? 'compact' : 'flexible',
      callback: (token) => {
        setFailed(false);
        onTokenChange(token);
      },
      'expired-callback': () => {
        onTokenChange('');
      },
      'error-callback': () => {
        setFailed(true);
        onTokenChange('');
      },
    });
    return () => {
      turnstile.remove(widgetId);
    };
  }, [ready, theme, attempt, onTokenChange]);

  return (
    <div>
      <div ref={containerRef} className="min-h-[65px]" />
      {failed ? (
        <p role="alert" className="text-xs text-[var(--color-danger)]">
          {t('theSecurityCheckCouldNotLoad')}
        </p>
      ) : null}
    </div>
  );
}
