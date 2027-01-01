'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import {
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
  Skeleton,
  cn,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { authClient } from '@/lib/auth-client';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotification,
  type AppNotification,
} from '@/lib/notifications-api';

const KEY = ['notifications'];
const REFRESH_MS = 60_000;

function Item({
  item,
  busy,
  onOpen,
  onToggle,
}: {
  item: AppNotification;
  busy: boolean;
  onOpen: () => void;
  onToggle: () => void;
}): React.ReactElement {
  const t = useTranslations('NotificationCentre');
  const title = (
    <>
      {item.read ? null : <span className="sr-only">{t('unread')} </span>}
      {item.title}
    </>
  );
  return (
    <li className="flex gap-3 border-b border-[var(--color-border)] py-3 last:border-b-0">
      <span
        aria-hidden="true"
        className={cn(
          'mt-1.5 h-2 w-2 shrink-0 rounded-full',
          item.read ? 'bg-transparent' : 'bg-[var(--color-primary)]',
        )}
      />
      <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
        {item.application_id ? (
          <Link
            href={`/app/applications?open=${item.application_id}`}
            onClick={onOpen}
            className={cn(
              'text-sm text-[var(--color-text)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]',
              item.read ? '' : 'font-semibold',
            )}
          >
            {title}
          </Link>
        ) : (
          <p className="text-sm text-[var(--color-text)]">{title}</p>
        )}
        {item.body ? (
          <p className="text-xs text-[var(--color-text-secondary)]">{item.body}</p>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-secondary)]">
          <time dateTime={item.created_at}>
            {new Date(item.created_at).toLocaleString(undefined, {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </time>
          <button
            type="button"
            disabled={busy}
            onClick={onToggle}
            aria-label={t('markAsReadTitle', {
              read: String(item.read),
              title: item.title,
            })}
            className="rounded-[var(--radius-sm)] py-1 font-medium text-[var(--color-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)] disabled:opacity-55"
          >
            {t('markAsRead', { read: String(item.read) })}
          </button>
        </div>
      </div>
    </li>
  );
}

export function NotificationCentre(): React.ReactElement {
  const t = useTranslations('NotificationCentre');
  const client = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const { data: session } = authClient.useSession();
  const { data, isError, isFetching, isPending, refetch } = useQuery({
    queryKey: KEY,
    queryFn: listNotifications,
    enabled: Boolean(session?.user),
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
  });
  const reload = (): Promise<void> => client.invalidateQueries({ queryKey: KEY });
  const mark = useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => markNotification(id, read),
    onSettled: reload,
  });
  const markAll = useMutation({ mutationFn: markAllNotificationsRead, onSettled: reload });

  const unread = data?.unread_count ?? 0;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && session?.user) void refetch();
      }}
    >
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? t('notificationsUnreadUnread', { unread }) : t('notifications')}
          className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-2)]"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {unread > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 min-w-4 rounded-[var(--radius-full)] bg-[var(--color-primary)] px-1 text-[10px] font-semibold leading-4 text-[var(--color-primary-foreground)]"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="overflow-y-auto sm:w-96">
        <SheetTitle className="text-lg font-semibold">{t('notifications')}</SheetTitle>
        <SheetDescription className="text-sm text-[var(--color-text-secondary)]">
          {unread > 0 ? t('countUnread', { count: unread }) : t('remindersForYourApplications')}
        </SheetDescription>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={unread === 0}
            loading={markAll.isPending}
            onClick={() => {
              markAll.mutate();
            }}
          >
            {t('markAllAsRead')}
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link
              href="/app/settings?tab=notifications"
              onClick={() => {
                setOpen(false);
              }}
            >
              {t('settings')}
            </Link>
          </Button>
        </div>
        {mark.isError || markAll.isError ? (
          <div className="mt-3">
            <FormMessage tone="error">{t('couldNotUpdateYourNotifications')}</FormMessage>
          </div>
        ) : null}
        {!session?.user ? (
          <p className="py-8 text-center text-sm text-[var(--color-text-secondary)]">
            {t('signInToSeeYourNotifications')}
          </p>
        ) : isError && !data ? (
          <div className="mt-4 space-y-3">
            <FormMessage tone="error">{t('couldNotLoadYourNotifications')}</FormMessage>
            <Button size="sm" variant="outline" loading={isFetching} onClick={() => void refetch()}>
              {t('tryAgain')}
            </Button>
          </div>
        ) : isPending ? (
          <div role="status" className="mt-4 space-y-3">
            <span className="sr-only">{t('loadingNotifications')}</span>
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : data.items.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--color-text-secondary)]">
            {t('nothingHereYetSetAFollow')}
          </p>
        ) : (
          <ul className="mt-2">
            {data.items.map((item) => (
              <Item
                key={item.id}
                item={item}
                busy={mark.isPending || markAll.isPending}
                onOpen={() => {
                  setOpen(false);
                  if (!item.read) mark.mutate({ id: item.id, read: true });
                }}
                onToggle={() => {
                  mark.mutate({ id: item.id, read: !item.read });
                }}
              />
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
