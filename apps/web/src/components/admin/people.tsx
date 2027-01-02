'use client';

import * as React from 'react';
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
          <DialogTitle>Flag {user?.email}</DialogTitle>
          <DialogDescription>
            The account keeps working. The flag reminds admins to look at it.
          </DialogDescription>
        </DialogHeader>
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (user) flag.mutate(user.id);
          }}
        >
          <label className="block text-sm font-medium text-[var(--color-text)]">
            Reason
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
              Flag account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Users(): React.ReactElement {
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
      title: isAdmin ? 'Remove the admin role?' : 'Make this user an admin?',
      description: isAdmin
        ? `${user.email} can no longer open the console.`
        : `${user.email} will see every account and can change everything in this console.`,
      action: isAdmin ? 'Remove role' : 'Make admin',
      run: async () => {
        await setUserRole(user.id, isAdmin ? 'user' : 'admin');
        await reload();
      },
    });
  }

  return (
    <div className="space-y-5">
      <SectionHeading title="Users">Find accounts, and give or take the admin role.</SectionHeading>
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
            aria-label="Name or email"
            placeholder="Name or email"
            leadingIcon={<Search className="h-4 w-4" />}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
        <Filter
          label="Sort by"
          value={sort}
          onChange={(next) => {
            setSort(next);
            setPage(0);
          }}
          options={[
            { value: 'newest', label: 'Newest first' },
            { value: 'usage', label: 'Most AI runs' },
          ]}
        />
      </form>
      <Loaded query={query}>
        {({ items, total }) => (
          <>
            {items.length === 0 ? (
              <Empty>No user matches.</Empty>
            ) : (
              <DataTable
                label="Users"
                head={['User', 'Role', 'Joined', 'Resumes', 'AI runs, 7 days', 'Actions']}
              >
                {items.map((user) => (
                  <tr key={user.id}>
                    <th scope="row" className="align-top font-medium">
                      {user.name}
                      <span className="block text-xs font-normal text-[var(--color-text-secondary)]">
                        {user.email}
                        {user.email_verified ? '' : ' (not verified)'}
                      </span>
                      {user.open_flags > 0 ? (
                        <Badge variant="warning" className="mt-1">
                          Flagged
                        </Badge>
                      ) : null}
                    </th>
                    <td>
                      {user.role === 'admin' ? <Badge variant="primary">Admin</Badge> : 'User'}
                    </td>
                    <td className="whitespace-nowrap">{formatTime(user.created_at)}</td>
                    <td className="tabular-nums">{user.resumes}</td>
                    <td className="tabular-nums">{user.ai_runs}</td>
                    <td>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Flag ${user.email}`}
                          onClick={() => {
                            setFlagging(user);
                          }}
                        >
                          Flag
                        </Button>
                        {user.id === session?.user.id ? null : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="whitespace-nowrap"
                            aria-label={`${user.role === 'admin' ? 'Remove admin role from' : 'Make admin:'} ${user.email}`}
                            onClick={() => {
                              askForRole(user);
                            }}
                          >
                            {user.role === 'admin' ? 'Remove admin role' : 'Make admin'}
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
  ai_limit: 'Keeps reaching the AI limit',
  job_burst: 'Very many jobs',
  manual: 'Flagged by an admin',
};

export function AbuseFlags(): React.ReactElement {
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
      <SectionHeading title="Abuse flags">
        Accounts with unusual activity. They are found automatically every 15 minutes, and admins
        can flag an account under Users. A flag blocks nothing.
      </SectionHeading>
      <Filter
        label="Status"
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(0);
        }}
        options={[
          { value: 'open', label: 'Open' },
          { value: 'resolved', label: 'Resolved' },
          { value: 'dismissed', label: 'Dismissed' },
          { value: '', label: 'Every status' },
        ]}
      />
      {update.isError ? <FormMessage tone="error">{update.error.message}</FormMessage> : null}
      <Loaded query={query}>
        {({ items, total }) => (
          <>
            {items.length === 0 ? <Empty>No flags here.</Empty> : null}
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
                      const name = { resolved: 'Resolve', dismissed: 'Dismiss', open: 'Reopen' }[
                        next
                      ];
                      return (
                        <Button
                          key={next}
                          size="sm"
                          variant="outline"
                          aria-label={`${name} the flag on ${flag.user_email}`}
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

const CATEGORY = { bug: 'Problem', idea: 'Idea', question: 'Question', other: 'Other' };

export function FeedbackInbox(): React.ReactElement {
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
      <SectionHeading title="Feedback">What users sent from the workspace.</SectionHeading>
      <Filter
        label="Status"
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(0);
        }}
        options={[
          { value: 'new', label: 'New' },
          { value: 'reviewed', label: 'Reviewed' },
          { value: 'closed', label: 'Closed' },
          { value: '', label: 'Every status' },
        ]}
      />
      {update.isError ? <FormMessage tone="error">{update.error.message}</FormMessage> : null}
      <Loaded query={query}>
        {({ items, total }) => (
          <>
            {items.length === 0 ? <Empty>No feedback here.</Empty> : null}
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
                          aria-label={`Mark as ${next}: feedback from ${item.user_email}`}
                          disabled={update.isPending}
                          onClick={() => {
                            update.mutate({ id: item.id, next });
                          }}
                        >
                          Mark as {next}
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
  const [scope, setScope] = React.useState('admin');
  const [page, setPage] = React.useState(0);
  const query = useQuery({
    queryKey: ['admin', 'audit', page, scope],
    queryFn: () => getAuditEvents(page, scope === 'admin'),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="space-y-5">
      <SectionHeading title="Audit log">
        Every change made in this console, and account events such as exports.
      </SectionHeading>
      <Filter
        label="Events"
        value={scope}
        onChange={(next) => {
          setScope(next);
          setPage(0);
        }}
        options={[
          { value: 'admin', label: 'Admin actions' },
          { value: 'every', label: 'All events' },
        ]}
      />
      <Loaded query={query}>
        {({ items, total }) => (
          <>
            {items.length === 0 ? (
              <Empty>Nothing was recorded yet.</Empty>
            ) : (
              <DataTable label="Audit log" head={['Time', 'Who', 'Action', 'Subject', 'Details']}>
                {items.map((event) => (
                  <tr key={event.id}>
                    <td className="whitespace-nowrap">{formatTime(event.created_at)}</td>
                    <td>{event.actor_email ?? 'Deleted account'}</td>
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
