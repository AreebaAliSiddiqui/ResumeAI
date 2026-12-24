'use client';

import { ShieldCheck } from 'lucide-react';
import Script from 'next/script';
import { useEffect, useId, useRef, useState } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
          theme?: 'light' | 'dark' | 'auto';
        },
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  onTokenChange: (token: string) => void;
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '1x00000000000000000000AA';

export function TurnstileWidget({ onTokenChange }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [verified, setVerified] = useState(false);
  const checkboxId = useId();

  useEffect(() => {
    if (!scriptLoaded || !containerRef.current || !window.turnstile) {
      return;
    }
    if (widgetIdRef.current) {
      return;
    }
    widgetIdRef.current = window.turnstile.render(containerRef.current, {
      sitekey: SITE_KEY,
      theme: 'auto',
      callback: (token) => {
        setVerified(true);
        onTokenChange(token);
      },
      'expired-callback': () => {
        setVerified(false);
        onTokenChange('');
      },
      'error-callback': () => {
        setVerified(false);
        onTokenChange('');
      },
    });
    return () => {
      if (widgetIdRef.current && window.turnstile?.remove) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [scriptLoaded, onTokenChange]);

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={() => {
          setScriptLoaded(true);
        }}
      />
      <div ref={containerRef} className={scriptLoaded ? 'min-h-[65px]' : 'hidden'} />
      {!scriptLoaded ? (
        <label
          htmlFor={checkboxId}
          className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[var(--color-text-muted)]"
        >
          <span className="flex items-center gap-2.5">
            <input
              id={checkboxId}
              type="checkbox"
              checked={verified}
              onChange={(e) => {
                const next = e.target.checked;
                setVerified(next);
                onTokenChange(next ? 'XXXX.DUMMY.TOKEN.XXXX' : '');
              }}
              className="h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-accent)]"
            />
            <span className="font-medium text-[var(--color-text)]">I&apos;m not a robot</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-accent)]" />
            Cloudflare
          </span>
        </label>
      ) : null}
    </div>
  );
}
