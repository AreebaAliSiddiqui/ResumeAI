'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Button } from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { unsubscribe } from '@/lib/notifications-api';

/** Asks first, because mail scanners open links on their own. */
export function UnsubscribeForm(): React.ReactElement {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = React.useState<'idle' | 'pending' | 'done'>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    // The button that had the focus is gone.
    if (state === 'done') headingRef.current?.focus();
  }, [state]);

  async function handleUnsubscribe(): Promise<void> {
    setState('pending');
    setError(null);
    try {
      await unsubscribe(token);
      setState('done');
    } catch (err: unknown) {
      setError(
        err instanceof Error && !(err instanceof TypeError)
          ? err.message
          : 'Could not reach the server. Check your connection and try again.',
      );
      setState('idle');
    }
  }

  return (
    <div className="w-full max-w-md space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-center">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-xl font-semibold text-[var(--color-text)] focus:outline-none"
      >
        {state === 'done' ? 'You are unsubscribed' : 'Stop follow-up reminder emails?'}
      </h1>
      <p className="text-sm text-[var(--color-text-secondary)]">
        {state === 'done'
          ? 'We will not email you follow-up reminders any more. You can turn them on again in your settings.'
          : 'Reminders in the app and emails about your account are not affected.'}
      </p>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {state !== 'done' && !token ? (
        <FormMessage tone="error">
          This link is incomplete. Open it from the email again, or use your settings.
        </FormMessage>
      ) : null}
      <div className="flex flex-wrap justify-center gap-2">
        {state !== 'done' && token ? (
          <Button loading={state === 'pending'} onClick={() => void handleUnsubscribe()}>
            Unsubscribe
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href="/app/settings?tab=notifications">Notification settings</Link>
        </Button>
      </div>
    </div>
  );
}
