'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Plus, Search } from 'lucide-react';
import {
  Button,
  EmptyState,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@resumeai/ui';

import { Tip } from '@/components/onboarding/tip';
import { FormMessage } from '@/components/form-message';
import { useTimeZone } from '@/components/use-time-zone';
import {
  filterApplications,
  sortApplications,
  STATUS_LABELS,
  toDay,
  type Filters,
  type FollowUpFilter,
  type Sort,
} from '@/lib/applications';
import {
  APPLICATION_STATUSES,
  deleteApplication,
  listApplications,
  updateApplication,
  type ApplicationChange,
  type ApplicationDetail,
  type ApplicationStatus,
  type ApplicationSummary,
} from '@/lib/applications-api';
import { ResumeApiError } from '@/lib/resumes-api';
import { ApplicationBoard } from './board';
import { ConfirmDialog, type Confirmation } from './confirm-dialog';
import { CreateApplicationDialog } from './create-dialog';
import { ApplicationDrawer } from './drawer';
import { ApplicationList } from './list';
import { ApplicationStatsPanel } from './stats';

const LIST_KEY = ['applications'];
const NO_FILTERS: Filters = { text: '', status: 'all', followUp: 'any' };
const FOLLOW_UP_LABELS: Record<FollowUpFilter, string> = {
  any: 'Any follow-up',
  due: 'Follow-up due',
  planned: 'With a follow-up',
  none: 'No follow-up',
};

/** Changes the address without asking the server for the page again. */
function setAddress(change: Record<string, string | null>, method: 'push' | 'replace'): void {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(change)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history[method === 'push' ? 'pushState' : 'replaceState'](null, '', url);
}

export function ApplicationTracker(): React.ReactElement {
  const client = useQueryClient();
  const params = useSearchParams();
  const view = params.get('view') === 'list' ? 'list' : 'board';
  const openId = params.get('open');
  const timeZone = useTimeZone();
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: LIST_KEY,
    queryFn: listApplications,
  });

  const [filters, setFilters] = React.useState(NO_FILTERS);
  const [sort, setSort] = React.useState<Sort>({ key: 'updated', descending: true });
  const [creating, setCreating] = React.useState(false);
  const [confirmation, setConfirmation] = React.useState<Confirmation | null>(null);
  const [busyIds, setBusyIds] = React.useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = React.useState<{ tone: 'error' | 'success'; text: string } | null>(
    null,
  );
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  const items = data ?? [];
  const today = toDay(new Date());
  // The board has a column for every status, so only the list filters by it.
  const activeFilters = view === 'board' ? { ...filters, status: 'all' as const } : filters;
  const shown = sortApplications(filterApplications(items, activeFilters, today), sort);
  const isFiltered = activeFilters.text.trim() !== '' || shown.length !== items.length;

  function setItems(change: (current: ApplicationSummary[]) => ApplicationSummary[]): void {
    client.setQueryData<ApplicationSummary[]>(LIST_KEY, (current) => change(current ?? []));
  }

  function storeDetail(detail: ApplicationDetail): void {
    client.setQueryData(['application', detail.id], detail);
    setItems((current) => current.map((item) => (item.id === detail.id ? detail : item)));
    void client.invalidateQueries({ queryKey: ['application-stats'] });
  }

  /** Someone else changed or deleted it, so what is on the screen is old. */
  async function reloadAfterConflict(err: unknown, id: string): Promise<void> {
    if (!(err instanceof ResumeApiError) || ![404, 409].includes(err.status)) return;
    await Promise.all([
      client.invalidateQueries({ queryKey: LIST_KEY }),
      client.invalidateQueries({ queryKey: ['application', id] }),
    ]);
  }

  async function handleMove(item: ApplicationSummary, status: ApplicationStatus): Promise<void> {
    if (item.status === status || busyIds.has(item.id)) return;
    // A request that is still running would bring the old column back.
    await client.cancelQueries({ queryKey: LIST_KEY });
    const place = (next: ApplicationStatus): void => {
      setItems((current) =>
        current.map((other) => (other.id === item.id ? { ...other, status: next } : other)),
      );
    };
    place(status);
    setMessage(null);
    setBusyIds((current) => new Set(current).add(item.id));
    try {
      storeDetail(await updateApplication(item.id, item.revision, { status }));
      setMessage({ tone: 'success', text: `Moved ${item.job_title} to ${STATUS_LABELS[status]}.` });
    } catch (err: unknown) {
      place(item.status);
      const reason = err instanceof ResumeApiError ? err.message : 'Check your connection.';
      setMessage({ tone: 'error', text: `Could not move ${item.job_title}. ${reason}` });
      await reloadAfterConflict(err, item.id);
    } finally {
      setBusyIds((current) => new Set([...current].filter((id) => id !== item.id)));
    }
  }

  async function handleSave(item: ApplicationDetail, change: ApplicationChange): Promise<void> {
    try {
      storeDetail(await updateApplication(item.id, item.revision, change));
    } catch (err: unknown) {
      await reloadAfterConflict(err, item.id);
      throw err;
    }
  }

  function handleDelete(item: ApplicationSummary): void {
    setConfirmation({
      title: 'Delete this application?',
      description: `“${item.job_title}” will be deleted with its contacts, notes and reminders, and no longer counts in your statistics. The saved job stays.`,
      action: 'Delete application',
      run: async () => {
        try {
          await deleteApplication(item.id);
        } catch (err: unknown) {
          // Already gone, for example deleted in another tab.
          if (!(err instanceof ResumeApiError && err.status === 404)) throw err;
        }
        setItems((current) => current.filter(({ id }) => id !== item.id));
        client.removeQueries({ queryKey: ['application', item.id] });
        void client.invalidateQueries({ queryKey: ['application-stats'] });
        void client.invalidateQueries({ queryKey: ['notifications'] });
        if (openId === item.id) setAddress({ open: null }, 'replace');
        setMessage({ tone: 'success', text: `Deleted ${item.job_title}.` });
        // What had the focus is gone.
        window.setTimeout(() => headingRef.current?.focus(), 50);
      },
    });
  }

  const open = (id: string): void => {
    setAddress({ open: id }, 'push');
  };
  const move = (item: ApplicationSummary, status: ApplicationStatus): void => {
    void handleMove(item, status);
  };

  const noMatches = (
    <div className="py-10 text-center">
      <p className="text-sm text-[var(--color-text-secondary)]">
        No applications match your filters.
      </p>
      <Button
        className="mt-3"
        size="sm"
        variant="outline"
        onClick={() => {
          setFilters(NO_FILTERS);
        }}
      >
        Clear filters
      </Button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight text-[var(--color-text)] focus:outline-none"
          >
            Applications
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Track every application from the first save to the answer.
          </p>
        </div>
        <Button
          onClick={() => {
            setCreating(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add application
        </Button>
      </div>

      <Tip id="applications" />

      {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}

      {!data && error ? (
        <div className="space-y-3">
          <FormMessage tone="error">{error.message}</FormMessage>
          <Button size="sm" variant="outline" loading={isFetching} onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : !data ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">Loading applications…</span>
          <Skeleton className="h-48 rounded-[var(--radius-lg)]" />
          <Skeleton className="h-64 rounded-[var(--radius-lg)]" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-8 w-8" aria-hidden="true" />}
          title="No applications yet"
          description="Add a saved job to follow it from Saved to Offer, with notes, contacts and reminders."
        />
      ) : (
        <>
          <ApplicationStatsPanel timeZone={timeZone} />
          <Tabs
            value={view}
            onValueChange={(next) => {
              setAddress({ view: next === 'list' ? 'list' : null }, 'replace');
            }}
          >
            <div className="flex flex-wrap items-center gap-3">
              <TabsList>
                <TabsTrigger value="board">Board</TabsTrigger>
                <TabsTrigger value="list">List</TabsTrigger>
              </TabsList>
              <div className="w-full sm:w-56">
                <Input
                  type="search"
                  aria-label="Search applications"
                  placeholder="Search job or company…"
                  leadingIcon={<Search className="h-4 w-4" />}
                  value={filters.text}
                  onChange={(event) => {
                    setFilters({ ...filters, text: event.target.value });
                  }}
                />
              </div>
              <div className="w-full sm:w-48">
                <Select
                  value={filters.followUp}
                  onValueChange={(value) => {
                    setFilters({ ...filters, followUp: value as FollowUpFilter });
                  }}
                >
                  <SelectTrigger aria-label="Filter by follow-up">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(FOLLOW_UP_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {view === 'list' ? (
                <div className="w-full sm:w-40">
                  <Select
                    value={filters.status}
                    onValueChange={(value) => {
                      setFilters({ ...filters, status: value as Filters['status'] });
                    }}
                  >
                    <SelectTrigger aria-label="Filter by status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      {APPLICATION_STATUSES.map((status) => (
                        <SelectItem key={status} value={status}>
                          {STATUS_LABELS[status]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <p role="status" className="text-xs text-[var(--color-text-secondary)]">
                {isFiltered
                  ? `${String(shown.length)} of ${String(items.length)} shown`
                  : `${String(items.length)} ${items.length === 1 ? 'application' : 'applications'}`}
              </p>
            </div>
            <TabsContent value="board" className="mt-4">
              {shown.length === 0 ? (
                noMatches
              ) : (
                <ApplicationBoard
                  items={shown}
                  today={today}
                  busyIds={busyIds}
                  onOpen={open}
                  onMove={move}
                />
              )}
            </TabsContent>
            <TabsContent value="list" className="mt-4">
              {shown.length === 0 ? (
                noMatches
              ) : (
                <ApplicationList
                  items={shown}
                  sort={sort}
                  today={today}
                  busyIds={busyIds}
                  onSort={setSort}
                  onOpen={open}
                  onMove={move}
                  onDelete={handleDelete}
                />
              )}
            </TabsContent>
          </Tabs>
        </>
      )}

      <CreateApplicationDialog
        open={creating}
        onOpenChange={setCreating}
        trackedJobIds={new Set(items.flatMap((item) => item.job_posting_id ?? []))}
        onCreated={(created) => {
          setItems((current) => [created, ...current.filter(({ id }) => id !== created.id)]);
          client.setQueryData(['application', created.id], created);
          void client.invalidateQueries({ queryKey: ['application-stats'] });
          setCreating(false);
          setMessage({ tone: 'success', text: `Added ${created.job_title}.` });
        }}
      />
      <ApplicationDrawer
        applicationId={openId}
        timeZone={timeZone}
        onClose={() => {
          setAddress({ open: null }, 'replace');
        }}
        onSave={handleSave}
        onDelete={handleDelete}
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
