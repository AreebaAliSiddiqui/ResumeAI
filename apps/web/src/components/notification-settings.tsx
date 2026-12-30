'use client';

import * as React from 'react';
import { Bell } from 'lucide-react';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { usePreferences, useTimeZone } from '@/components/use-time-zone';
import type { NotificationPreferences } from '@/lib/notifications-api';

const CHANNELS: {
  key: 'follow_up_email' | 'follow_up_in_app';
  label: string;
  hint: string;
}[] = [
  {
    key: 'follow_up_email',
    label: 'Email me follow-up reminders',
    hint: 'One email on the follow-up date you set. Only sent to a verified address.',
  },
  {
    key: 'follow_up_in_app',
    label: 'Show follow-up reminders in the app',
    hint: 'They appear under the bell at the top of the page.',
  },
];

/** Saves every change at once, as there is nothing to review first. */
export function NotificationSettings(): React.ReactElement {
  const { query, mutation } = usePreferences();
  const timeZone = useTimeZone();
  // Some browsers report older names that are missing from their own list.
  const zones = React.useMemo(
    () => [...new Set([timeZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort(),
    [timeZone],
  );

  function save(change: Partial<NotificationPreferences>): void {
    mutation.mutate(change);
  }

  return (
    <div className="space-y-5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
      <div className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
        <h2 className="text-base font-semibold">Notifications</h2>
      </div>
      {!query.data ? (
        query.isError ? (
          <div className="space-y-3">
            <FormMessage tone="error">Could not load your notification settings.</FormMessage>
            <Button
              size="sm"
              variant="outline"
              loading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <div role="status" className="space-y-3">
            <span className="sr-only">Loading notification settings…</span>
            <Skeleton className="h-11" />
            <Skeleton className="h-11" />
          </div>
        )
      ) : (
        <>
          {CHANNELS.map(({ key, label, hint }) => (
            <label key={key} className="flex cursor-pointer items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={query.data[key]}
                aria-describedby={`${key}-hint`}
                onChange={(event) => {
                  if (!mutation.isPending) save({ [key]: event.target.checked });
                }}
                className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]"
              />
              <span>
                {label}
                <span
                  id={`${key}-hint`}
                  className="block text-xs text-[var(--color-text-secondary)]"
                >
                  {hint}
                </span>
              </span>
            </label>
          ))}
          <div className="max-w-sm">
            <p className="mb-1 text-xs font-medium text-[var(--color-text-secondary)]">Time zone</p>
            <Select
              value={timeZone}
              onValueChange={(zone) => {
                save({ time_zone: zone });
              }}
            >
              <SelectTrigger aria-label="Time zone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {zones.map((zone) => (
                  <SelectItem key={zone} value={zone}>
                    {zone.replaceAll('_', ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
              Reminders are sent at 09:00 in this time zone.
            </p>
          </div>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Emails about your account, such as password resets, are always sent.
          </p>
          {mutation.isError ? (
            <FormMessage tone="error">Could not save the change. Please try again.</FormMessage>
          ) : mutation.isSuccess ? (
            <FormMessage tone="success">Saved.</FormMessage>
          ) : null}
        </>
      )}
    </div>
  );
}
