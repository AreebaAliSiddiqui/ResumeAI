'use client';

import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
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
    get label() {
      return translate('NotificationSettings.emailMeFollowUpReminders');
    },
    get hint() {
      return translate('NotificationSettings.oneEmailOnTheFollowUp');
    },
  },
  {
    key: 'follow_up_in_app',
    get label() {
      return translate('NotificationSettings.showFollowUpRemindersInThe');
    },
    get hint() {
      return translate('NotificationSettings.theyAppearUnderTheBellAt');
    },
  },
];

/** Saves every change at once, as there is nothing to review first. */
export function NotificationSettings(): React.ReactElement {
  const t = useTranslations('NotificationSettings');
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
        <h2 className="text-base font-semibold">{t('notifications')}</h2>
      </div>
      {!query.data ? (
        query.isError ? (
          <div className="space-y-3">
            <FormMessage tone="error">{t('couldNotLoadYourNotificationSettings')}</FormMessage>
            <Button
              size="sm"
              variant="outline"
              loading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {t('tryAgain')}
            </Button>
          </div>
        ) : (
          <div role="status" className="space-y-3">
            <span className="sr-only">{t('loadingNotificationSettings')}</span>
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
            <p className="mb-1 text-xs font-medium text-[var(--color-text-secondary)]">
              {t('timeZone')}
            </p>
            <Select
              value={timeZone}
              onValueChange={(zone) => {
                save({ time_zone: zone });
              }}
            >
              <SelectTrigger aria-label={t('timeZone')}>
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
              {t('remindersAreSentAt0900')}
            </p>
          </div>
          <p className="text-xs text-[var(--color-text-secondary)]">
            {t('emailsAboutYourAccountSuchAs')}
          </p>
          {mutation.isError ? (
            <FormMessage tone="error">{t('couldNotSaveTheChangePlease')}</FormMessage>
          ) : mutation.isSuccess ? (
            <FormMessage tone="success">{t('saved')}</FormMessage>
          ) : null}
        </>
      )}
    </div>
  );
}
