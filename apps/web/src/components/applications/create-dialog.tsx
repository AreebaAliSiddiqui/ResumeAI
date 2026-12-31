'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import {
  createApplication,
  type ApplicationDetail,
  type ApplicationStatus,
} from '@/lib/applications-api';
import { listJobs } from '@/lib/jobs-api';
import { StatusSelect } from './status-select';

function CreateForm({
  trackedJobIds,
  onCreated,
  onCancel,
}: {
  trackedJobIds: ReadonlySet<string>;
  onCreated: (created: ApplicationDetail) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [query, setQuery] = React.useState('');
  const [jobId, setJobId] = React.useState('');
  const [status, setStatus] = React.useState<ApplicationStatus>('saved');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Always fresh: a job may just have been imported or deleted.
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: () => listJobs(), staleTime: 0 });

  const available = (jobs.data ?? []).filter((job) => !trackedJobIds.has(job.id));
  const needle = query.trim().toLocaleLowerCase();
  const shown = available.filter((job) =>
    `${job.title} ${job.company ?? ''}`.toLocaleLowerCase().includes(needle),
  );

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (!jobId || saving) return;
    setSaving(true);
    setError(null);
    try {
      onCreated(await createApplication(jobId, status));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add the application.');
      setSaving(false);
    }
  }

  return (
    <form className="mt-4 space-y-4" onSubmit={(event) => void handleSubmit(event)}>
      {jobs.isError ? (
        <div className="space-y-3">
          <FormMessage tone="error">Could not load your saved jobs.</FormMessage>
          <Button
            size="sm"
            variant="outline"
            loading={jobs.isFetching}
            onClick={() => void jobs.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : !jobs.data ? (
        <p className="text-sm text-[var(--color-text-secondary)]">Loading saved jobs…</p>
      ) : available.length === 0 ? (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {jobs.data.length === 0
            ? 'You have no saved jobs yet. Import one first.'
            : 'All your saved jobs are already in the tracker. Import another one first.'}
        </p>
      ) : (
        <>
          <Input
            aria-label="Search saved jobs"
            placeholder="Search saved jobs…"
            leadingIcon={<Search className="h-4 w-4" />}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          <fieldset className="min-w-0">
            <legend className="mb-1 text-xs font-medium text-[var(--color-text-secondary)]">
              Saved job
            </legend>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-border)] p-1">
              {shown.map((job) => (
                <label
                  key={job.id}
                  className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-sm text-[var(--color-text)] hover:bg-[var(--color-surface-2)] has-[:checked]:bg-[var(--color-sage-soft)]"
                >
                  <input
                    type="radio"
                    name="job"
                    value={job.id}
                    checked={jobId === job.id}
                    onChange={() => {
                      setJobId(job.id);
                    }}
                    className="mt-1 accent-[var(--color-primary)]"
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {job.title}
                    {job.company ? (
                      <span className="block text-xs text-[var(--color-text-secondary)]">
                        {job.company}
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
              {shown.length === 0 ? (
                <p className="px-3 py-2 text-sm text-[var(--color-text-secondary)]">
                  No saved jobs match your search.
                </p>
              ) : null}
            </div>
          </fieldset>
          <div>
            <p className="mb-1 text-xs font-medium text-[var(--color-text-secondary)]">Status</p>
            <StatusSelect value={status} label="Status" onChange={setStatus} />
          </div>
        </>
      )}
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <DialogFooter>
        <Button variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
        <Button asChild variant="outline">
          <Link href="/app/jobs">Import a job</Link>
        </Button>
        {available.length > 0 ? (
          <Button type="submit" loading={saving} disabled={!jobId}>
            Add application
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

export function CreateApplicationDialog({
  open,
  onOpenChange,
  trackedJobIds,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trackedJobIds: ReadonlySet<string>;
  onCreated: (created: ApplicationDetail) => void;
}): React.ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="pr-8">
          <DialogTitle>Add an application</DialogTitle>
          <DialogDescription>
            Choose the saved job. The resume you last tailored for it is linked for you.
          </DialogDescription>
        </DialogHeader>
        <CreateForm
          trackedJobIds={trackedJobIds}
          onCreated={onCreated}
          onCancel={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
