'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { unsubscribe } from '@/lib/notifications-api';

/** Asks first, because mail scanners open links on their own. */
export function UnsubscribeForm(): React.ReactElement {
  const t = useTranslations('UnsubscribeForm');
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
          : t('couldNotReachTheServerCheck'),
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
        {state === 'done' ? t('youAreUnsubscribed') : t('stopFollowUpReminderEmails')}
      </h1>
      <p className="text-sm text-[var(--color-text-secondary)]">
        {state === 'done' ? t('weWillNotEmailYouFollow') : t('remindersInTheAppAndEmails')}
      </p>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {state !== 'done' && !token ? (
        <FormMessage tone="error">{t('thisLinkIsIncompleteOpenIt')}</FormMessage>
      ) : null}
      <div className="flex flex-wrap justify-center gap-2">
        {state !== 'done' && token ? (
          <Button loading={state === 'pending'} onClick={() => void handleUnsubscribe()}>
            {t('unsubscribe')}
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href="/app/settings?tab=notifications">{t('notificationSettings')}</Link>
        </Button>
      </div>
    </div>
  );
}
