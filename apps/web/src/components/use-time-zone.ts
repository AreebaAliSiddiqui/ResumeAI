'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { browserTimeZone } from '@/lib/applications';
import {
  getPreferences,
  updatePreferences,
  type NotificationPreferences,
} from '@/lib/notifications-api';

const PREFERENCES_KEY = ['notification-preferences'];

export function usePreferences() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: PREFERENCES_KEY, queryFn: getPreferences });
  const mutation = useMutation({
    mutationFn: updatePreferences,
    onSuccess: (saved: NotificationPreferences) => {
      client.setQueryData(PREFERENCES_KEY, saved);
    },
  });
  return { query, mutation };
}

/** The time zone for reminders. The first time, the one of the browser is stored. */
export function useTimeZone(): string {
  const { query, mutation } = usePreferences();
  const { mutate } = mutation;
  const missing = query.data?.time_zone === null;
  React.useEffect(() => {
    if (missing) mutate({ time_zone: browserTimeZone() });
  }, [missing, mutate]);
  return query.data?.time_zone ?? browserTimeZone();
}
