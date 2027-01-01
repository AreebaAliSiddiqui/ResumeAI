'use client';

import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
} from '@resumeai/ui';

import { ConfirmDialog, type Confirmation } from '@/components/applications/confirm-dialog';
import { FormMessage } from '@/components/form-message';
import { formatTime, readableName } from '@/lib/admin';
import {
  flagUser,
  getAbuseFlags,
  getAuditEvents,
  getFeedback,
  getUsers,
  setAbuseFlagStatus,
  setFeedbackStatus,
  setUserRole,
  type AdminUser,
} from '@/lib/admin-api';
import { authClient } from '@/lib/auth-client';
import { CARD, DataTable, Empty, Filter, Loaded, Pager, SectionHeading } from './parts';

/** Every change can show up in more than one section, and always in the audit log. */
function useReloadConsole(): () => Promise<void> {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ['admin'] });
}

function FlagDialog({
  user,
  onClose,
}: {
  user: AdminUser | null;
  onClose: () => void;
}): React.ReactElement {
  const t = useTranslations('AdminPeople');
  const reload = useReloadConsole();
  const [detail, setDetail] = React.useState('');
  const flag = useMutation({
    mutationFn: (id: string) => flagUser(id, detail.trim()),
    onSuccess: async () => {
      await reload();
      setDetail('');
      onClose();
    },
  });
  return (
    <Dialog
      open={user !== null}
      onOpenChange={(open) => {
        if (open || flag.isPending) return;
        flag.reset();
        onClose();
      }}
    >
      <DialogContent>
        <DialogHeader className="pr-8 [overflow-wrap:anywhere]">
          <DialogTitle>{t('flagEmail', { email: user?.email ?? '' })}</DialogTitle>
          <DialogDescription>{t('theAccountKeepsWorkingTheFlag')}</DialogDescription>
        </DialogHeader>
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (user) flag.mutate(user.id);
          }}
        >
          <label className="block text-sm font-medium text-[var(--color-text)]">
            {t('reason')}
            <Textarea
              className="mt-2"
              rows={3}
              required
              maxLength={500}
              value={detail}
              onChange={(event) => {
                setDetail(event.target.value);
              }}
            />
          </label>
          {flag.isError ? <FormMessage tone="error">{flag.error.message}</FormMessage> : null}
          <DialogFooter>
            <Button type="submit" disabled={!detail.trim()} loading={flag.isPending}>
              {t('flagAccount')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Users(): React.ReactElement {
  const t = useTranslations('AdminPeople');
  const reload = useReloadConsole();
  const { data: session } = authClient.useSession();
  const [text, setText] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [sort, setSort] = React.useState('newest');
  const [page, setPage] = React.useState(0);
  const [flagging, setFlagging] = React.useState<AdminUser | null>(null);
  const [confirmation, setConfirmation] = React.useState<Confirmation | null>(null);
  const query = useQuery({
    queryKey: ['admin', 'users', page, search, sort],
    queryFn: () => getUsers(page, search, sort),
    placeholderData: keepPreviousData,
  });

  function askForRole(user: AdminUser): void {
    const isAdmin = user.role === 'admin';
    setConfirmation({
      title: isAdmin ? t('removeTheAdminRole') : t('makeThisUserAnAdmin'),
      description: isAdmin
        ? t('emailCanNoLongerOpenThe', { email: user.email })
        : t('emailWillSeeEveryAccountAnd', { email: user.email }),
      action: isAdmin ? t('removeRole') : t('makeAdmin'),
      run: async () => {
        await setUserRole(user.id, isAdmin ? 'user' : 'admin');
        await reload();
      },
    });
  }

  return (
    <div className="space-y-5">
      <SectionHeading title={t('users')}>{t('findAccountsAndGiveOrTake')}</SectionHeading>
      <form
        role="search"
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(text.trim());
          setPage(0);
        }}
      >
        <div className="min-w-56 flex-1 sm:max-w-sm">
          <Input
            type="search"
            aria-label={t('nameOrEmail')}
            placeholder={t('nameOrEmail')}
            leadingIcon={<Search className="h-4 w-4" />}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
        <Button type="submit" variant="outline">
          {t('search')}
        </Button>
        <Filter
          label={t('sortBy')}
          value={sort}
          onChange={(next) => {
            setSort(next);
            setPage(0);
          }}
          options={[
            { value: 'newest', label: t('newestFirst') },
            { value: 'usage', label: t('mostAiRuns') },
          ]}
        />
      </form>
      <Loaded query={query}>
        {({ items, total }) => (
          <>
            {items.length === 0 ? (
              <Empty>{t('noUserMatches')}</Empty>
            ) : (
              <DataTable
                label={t('users')}
                head={[
                  t('user'),
                  t('role'),
                  t('joined'),
                  t('resumes'),
                  t('aiRuns7Days'),
                  t('actions'),
                ]}
              >
                {items.map((user) => (
                  <tr key={user.id}>
                    <th scope="row" className="align-top font-medium">
                      {user.name}
                      <span className="block text-xs font-normal text-[var(--color-text-secondary)]">
                        {user.email}
                        {user.email_verified ? '' : t('notVerified')}
                      </span>
                      {user.open_flags > 0 ? (
                        <Badge variant="warning" className="mt-1">
                          {t('flagged')}
                        </Badge>
                      ) : null}
                    </th>
                    <td>
                      {user.role === 'admin' ? (
                        <Badge variant="primary">{t('admin')}</Badge>
                      ) : (
                        t('user')
                      )}
                    </td>
                    <td className="whitespace-nowrap">{formatTime(user.created_at)}</td>
                    <td className="tabular-nums">{user.resumes}</td>
                    <td className="tabular-nums">{user.ai_runs}</td>
                    <td>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={t('flagEmail', { email: user.email })}
                          onClick={() => {
                            setFlagging(user);
                          }}
                        >
                          {t('flag')}
                        </Button>
                        {user.id === session?.user.id ? null : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="whitespace-nowrap"
                            aria-label={`${user.role === 'admin' ? t('removeAdminRoleFrom') : t('makeAdmin2')} ${user.email}`}
                            onClick={() => {
                              askForRole(user);
                            }}
                          >
                            {user.role === 'admin' ? t('removeAdminRole') : t('makeAdmin')}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </DataTable>
            )}
            <Pager page={page} total={total} onChange={setPage} />
          </>
        )}
      </Loaded>
      <FlagDialog
        user={flagging}
        onClose={() => {
          setFlagging(null);
        }}
      />
      <ConfirmDialog
        confirmation={confirmation}
        onClose={() => {
          setConfirmation(null);
        }}
      />
    </div>
  );
}

const ABUSE_KINDS: Record<string, string> = {
  get ai_limit() {
    return translate('AdminPeople.keepsReachingTheAiLimit');
  },
  get job_burst() {
    return translate('AdminPeople.veryManyJobs');
  },
  get manual() {
    return translate('AdminPeople.flaggedByAnAdmin');
  },
};

export function AbuseFlags(): React.ReactElement {
  const t = useTranslations('AdminPeople');
  const reload = useReloadConsole();
  const [status, setStatus] = React.useState('open');
  const [page, setPage] = React.useState(0);
  const query = useQuery({
    queryKey: ['admin', 'abuse', page, status],
    queryFn: () => getAbuseFlags(page, status),
    placeholderData: keepPreviousData,
  });
  const update = useMutation({
    mutationFn: ({ id, next }: { id: string; next: 'open' | 'resolved' | 'dismissed' }) =>
      setAbuseFlagStatus(id, next),
    onSettled: reload,
  });
  return (
    <div className="space-y-5">
      <SectionHeading title={t('abuseFlags')}>
        {t('accountsWithUnusualActivityTheyAre')}
      </SectionHeading>
      <Filter
        label={t('status')}
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(0);
        }}
        options={[
          { value: 'open', label: t('open') },
          { value: 'resolved', label: t('resolved') },
          { value: 'dismissed', label: t('dismissed') },
          { value: '', label: t('everyStatus') },
        ]}
      />
      {update.isError ? <FormMessage tone="error">{update.error.message}</FormMessage> : null}
      <Loaded query={query}>
        {({ items, total }) => (
          <>
            {items.length === 0 ? <Empty>{t('noFlagsHere')}</Empty> : null}
            <ul className="space-y-3">
              {items.map((flag) => (
                <li key={flag.id} className={`${CARD} flex flex-wrap justify-between gap-3`}>
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="font-medium text-[var(--color-text)]">{flag.user_email}</p>
                    <p className="text-sm text-[var(--color-text)]">
                      {ABUSE_KINDS[flag.kind] ?? readableName(flag.kind)}
                      {flag.detail ? `. ${flag.detail}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                      {formatTime(flag.created_at)}, {flag.status}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    {(flag.status === 'open'
                      ? (['resolved', 'dismissed'] as const)
                      : (['open'] as const)
                    ).map((next) => {
                      const name = {
                        resolved: t('resolve'),
                        dismissed: t('dismiss'),
                        open: t('reopen'),
                      }[next];
                      return (
                        <Button
                          key={next}
                          size="sm"
                          variant="outline"
                          aria-label={t('nameTheFlagOnUseremail', {
                            name,
                            userEmail: flag.user_email,
                          })}
                          disabled={update.isPending}
                          onClick={() => {
                            update.mutate({ id: flag.id, next });
                          }}
                        >
                          {name}
                        </Button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
            <Pager page={page} total={total} onChange={setPage} />
          </>
        )}
      </Loaded>
    </div>
  );
}

const CATEGORY = {
  get bug() {
    return translate('AdminPeople.problem');
  },
  get idea() {
    return translate('AdminPeople.idea');
  },
  get question() {
    return translate('AdminPeople.question');
  },
  get other() {
    return translate('AdminPeople.other');
  },
};

export function FeedbackInbox(): React.ReactElement {
  const t = useTranslations('AdminPeople');
  const reload = useReloadConsole();
  const [status, setStatus] = React.useState('new');
  const [page, setPage] = React.useState(0);
  const query = useQuery({
    queryKey: ['admin', 'feedback', page, status],
    queryFn: () => getFeedback(page, status),
    placeholderData: keepPreviousData,
  });
  const update = useMutation({
    mutationFn: ({ id, next }: { id: string; next: 'new' | 'reviewed' | 'closed' }) =>
      setFeedbackStatus(id, next),
    onSettled: reload,
  });
  return (
    <div className="space-y-5">
      <SectionHeading title={t('feedback')}>{t('whatUsersSentFromTheWorkspace')}</SectionHeading>
      <Filter
        label={t('status')}
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(0);
        }}
        options={[
          { value: 'new', label: t('new') },
          { value: 'reviewed', label: t('reviewed') },
          { value: 'closed', label: t('closed') },
          { value: '', label: t('everyStatus') },
        ]}
      />
      {update.isError ? <FormMessage tone="error">{update.error.message}</FormMessage> : null}
      <Loaded query={query}>
        {({ items, total }) => (
          <>
            {items.length === 0 ? <Empty>{t('noFeedbackHere')}</Empty> : null}
            <ul className="space-y-3">
              {items.map((item) => (
                <li key={item.id} className={CARD}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                    <Badge variant="secondary">{CATEGORY[item.category]}</Badge>
                    <span className="[overflow-wrap:anywhere]">{item.user_email}</span>
                    <span>{formatTime(item.created_at)}</span>
                    {item.page ? <code>{item.page}</code> : null}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--color-text)] [overflow-wrap:anywhere]">
                    {item.message}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(['new', 'reviewed', 'closed'] as const)
                      .filter((next) => next !== item.status)
                      .map((next) => (
                        <Button
                          key={next}
                          size="sm"
                          variant="outline"
                          aria-label={t('markAsNextFeedbackFromUseremail', {
                            next,
                            userEmail: item.user_email,
                          })}
                          disabled={update.isPending}
                          onClick={() => {
                            update.mutate({ id: item.id, next });
                          }}
                        >
                          {t('markAsNext', { next })}
                        </Button>
                      ))}
                  </div>
                </li>
              ))}
            </ul>
            <Pager page={page} total={total} onChange={setPage} />
          </>
        )}
      </Loaded>
    </div>
  );
}

export function AuditLog(): React.ReactElement {
  const t = useTranslations('AdminPeople');
  const [scope, setScope] = React.useState('admin');
  const [page, setPage] = React.useState(0);
  const query = useQuery({
    queryKey: ['admin', 'audit', page, scope],
    queryFn: () => getAuditEvents(page, scope === 'admin'),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="space-y-5">
      <SectionHeading title={t('auditLog')}>{t('everyChangeMadeInThisConsole')}</SectionHeading>
      <Filter
        label={t('events')}
        value={scope}
        onChange={(next) => {
          setScope(next);
          setPage(0);
        }}
        options={[
          { value: 'admin', label: t('adminActions') },
          { value: 'every', label: t('allEvents') },
        ]}
      />
      <Loaded query={query}>
        {({ items, total }) => (
          <>
            {items.length === 0 ? (
              <Empty>{t('nothingWasRecordedYet')}</Empty>
            ) : (
              <DataTable
                label={t('auditLog')}
                head={[t('time'), t('who'), t('action'), t('subject'), t('details')]}
              >
                {items.map((event) => (
                  <tr key={event.id}>
                    <td className="whitespace-nowrap">{formatTime(event.created_at)}</td>
                    <td>{event.actor_email ?? t('deletedAccount')}</td>
                    <td className="whitespace-nowrap">{readableName(event.action)}</td>
                    <td>
                      {readableName(event.resource_type)}
                      <span className="block font-mono text-xs text-[var(--color-text-secondary)]">
                        {event.resource_id}
                      </span>
                    </td>
                    <td className="min-w-48 font-mono text-xs [overflow-wrap:anywhere]">
                      {event.metadata ? JSON.stringify(event.metadata) : ''}
                    </td>
                  </tr>
                ))}
              </DataTable>
            )}
            <Pager page={page} total={total} onChange={setPage} />
          </>
        )}
      </Loaded>
    </div>
  );
}
