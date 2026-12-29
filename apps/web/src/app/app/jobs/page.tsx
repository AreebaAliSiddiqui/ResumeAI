'use client';

import * as React from 'react';
import { Briefcase, Building2, ExternalLink, Globe, MapPin, Search, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@resumeai/ui';

import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { PrivacyShield } from '@/components/privacy-shield';
import {
  createJob,
  deleteJob,
  fetchJobUrl,
  getJob,
  JobApiError,
  listJobs,
  type JobPostingRecord,
  type JobPostingSummary,
} from '@/lib/jobs-api';

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function JobsPage(): React.ReactElement {
  const [jobs, setJobs] = React.useState<JobPostingSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState('');
  const [importTab, setImportTab] = React.useState<'paste' | 'url'>('paste');

  const [urlInput, setUrlInput] = React.useState('');
  const [fetchedUrl, setFetchedUrl] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState('');
  const [company, setCompany] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [description, setDescription] = React.useState('');

  const [fetchingUrl, setFetchingUrl] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [selectedJob, setSelectedJob] = React.useState<JobPostingRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = React.useState(false);
  const { usage } = useAiUsage();

  const refresh = React.useCallback(async (search?: string): Promise<void> => {
    setLoading(true);
    try {
      const items = await listJobs(search);
      setJobs(items);
    } catch (err: unknown) {
      setError(err instanceof JobApiError ? err.message : 'Unable to load saved jobs.');
    } finally {
      setLoading(false);
    }
  }, []);

  const didMountRef = React.useRef(false);
  React.useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      void refresh();
      return;
    }
    const timer = setTimeout(() => {
      void refresh(query);
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [query, refresh]);

  async function handleFetchUrl(): Promise<void> {
    if (!urlInput.trim()) return;
    setFetchingUrl(true);
    setError(null);
    setNotice(null);
    try {
      const result = await fetchJobUrl(urlInput.trim());
      setFetchedUrl(result.final_url);
      setDescription(result.description);
      if (result.title && !title.trim()) setTitle(result.title);
      if (result.company && !company.trim()) setCompany(result.company);
      if (result.location && !location.trim()) setLocation(result.location);
      setNotice('Job text fetched and cleaned. Review the fields below and click Save Job.');
    } catch (err: unknown) {
      setError(err instanceof JobApiError ? err.message : 'Could not fetch that job URL.');
    } finally {
      setFetchingUrl(false);
    }
  }

  async function handleSaveJob(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!description.trim() && !urlInput.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createJob({
        title: title.trim() || null,
        company: company.trim() || null,
        location: location.trim() || null,
        description: description.trim() || null,
        url: importTab === 'url' ? (fetchedUrl ?? urlInput.trim()) || null : null,
      });
      setTitle('');
      setCompany('');
      setLocation('');
      setDescription('');
      setUrlInput('');
      setFetchedUrl(null);
      setNotice(
        `Saved "${created.title}" with ${String(created.requirements.length)} extracted requirements.`,
      );
      setSelectedJob(created);
      await refresh(query);
    } catch (err: unknown) {
      setError(err instanceof JobApiError ? err.message : 'Could not save job posting.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(job: JobPostingSummary): Promise<void> {
    setError(null);
    try {
      await deleteJob(job.id);
      setJobs((prev) => prev.filter((item) => item.id !== job.id));
      if (selectedJob?.id === job.id) {
        setSelectedJob(null);
      }
    } catch (err: unknown) {
      setError(err instanceof JobApiError ? err.message : 'Could not delete job posting.');
    }
  }

  async function handleOpenJob(jobId: string): Promise<void> {
    setLoadingDetail(true);
    setError(null);
    try {
      const detail = await getJob(jobId);
      setSelectedJob(detail);
    } catch (err: unknown) {
      setError(err instanceof JobApiError ? err.message : 'Could not load job details.');
    } finally {
      setLoadingDetail(false);
    }
  }

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return jobs;
    return jobs.filter((job) =>
      [job.title, job.company ?? '', job.location ?? ''].some((val) =>
        val.toLowerCase().includes(needle),
      ),
    );
  }, [jobs, query]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">Jobs</h1>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          Import target job descriptions by pasting text or fetching a public URL, then run Match
          Radar inside the resume editor.
        </p>
        <AiUsageNote usage={usage} whenEmpty="Requirement extraction still works without AI." />
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[var(--color-success)]/30 bg-[var(--color-success-soft)] px-4 py-3 text-sm text-[var(--color-success)]"
        >
          {notice}
        </div>
      ) : null}

      {/* Import Card */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">Import a Job</h2>

        <form
          onSubmit={(e) => {
            void handleSaveJob(e);
          }}
          className="space-y-4"
        >
          <Tabs
            value={importTab}
            onValueChange={(val) => {
              setImportTab(val as 'paste' | 'url');
            }}
          >
            <TabsList>
              <TabsTrigger value="paste">Paste text</TabsTrigger>
              <TabsTrigger value="url">Import from URL</TabsTrigger>
            </TabsList>

            <TabsContent value="url" className="space-y-3 pt-2">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="min-w-0 flex-1">
                  <Input
                    aria-label="Job posting URL"
                    type="url"
                    placeholder="https://company.com/careers/senior-engineer"
                    leadingIcon={<Globe className="h-4 w-4" aria-hidden="true" />}
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={fetchingUrl || !urlInput.trim()}
                  onClick={() => {
                    void handleFetchUrl();
                  }}
                >
                  {fetchingUrl ? 'Fetching…' : 'Fetch & Clean'}
                </Button>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Public pages are fetched server-side with SSRF protection and cleaned with
                trafilatura. If a site blocks automated access, paste the description below.
              </p>
            </TabsContent>

            <TabsContent value="paste" className="pt-2">
              <p className="text-xs text-[var(--color-text-secondary)]">
                Paste the full job posting below. Requirements are extracted into must-have and
                nice-to-have lists automatically.
              </p>
            </TabsContent>
          </Tabs>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="job-title"
                className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Title
              </label>
              <Input
                id="job-title"
                placeholder="e.g. Senior Backend Engineer"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                }}
              />
            </div>
            <div>
              <label
                htmlFor="job-company"
                className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Company
              </label>
              <Input
                id="job-company"
                placeholder="e.g. Contoso"
                value={company}
                onChange={(e) => {
                  setCompany(e.target.value);
                }}
              />
            </div>
            <div>
              <label
                htmlFor="job-location"
                className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Location
              </label>
              <Input
                id="job-location"
                placeholder="e.g. Remote / London"
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                }}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="job-description"
              className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]"
            >
              Job description
            </label>
            <Textarea
              id="job-description"
              rows={6}
              placeholder="Paste the job description here (or fetch it from a URL above)…"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
              }}
            />
          </div>

          <Button
            type="submit"
            disabled={saving || (!description.trim() && (importTab !== 'url' || !urlInput.trim()))}
          >
            {saving ? 'Saving & Extracting…' : 'Save Job'}
          </Button>
        </form>
      </section>

      {/* Job Library */}
      <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[var(--color-text)]">Saved Jobs</h2>
          {jobs.length > 0 ? (
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <Input
                aria-label="Search jobs"
                placeholder="Search jobs…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                }}
                className="pl-9"
              />
            </div>
          ) : null}
        </div>

        {loading ? (
          <p className="text-sm text-[var(--color-text-secondary)]">Loading saved jobs…</p>
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="h-8 w-8" aria-hidden="true" />}
            title="No saved jobs yet"
            description="Paste a job description or import from a URL to build your target job library."
          />
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--color-text-secondary)]">
            No jobs match &ldquo;{query}&rdquo;.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((job) => (
              <article
                key={job.id}
                className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void handleOpenJob(job.id);
                      }}
                      className="text-left text-sm font-semibold text-[var(--color-text)] hover:text-[var(--color-primary)]"
                    >
                      {job.title}
                    </button>
                    <Badge variant="outline" className="shrink-0">
                      {job.source_type === 'url' ? 'URL' : 'Text'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-text-secondary)]">
                    {job.company ? (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {job.company}
                      </span>
                    ) : null}
                    {job.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {job.location}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="secondary">{job.must_have_count} must-have</Badge>
                    <Badge variant="outline">{job.nice_to_have_count} nice-to-have</Badge>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-2.5 text-xs text-[var(--color-text-secondary)]">
                  <span>Saved {formatUpdatedAt(job.updated_at)}</span>
                  <div className="flex items-center gap-1">
                    {job.source_url ? (
                      <a
                        href={job.source_url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open source link for ${job.title}`}
                        className="rounded p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-primary)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${job.title}`}
                      className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                      onClick={() => {
                        void handleDelete(job);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Job Details / Extracted Requirements Dialog */}
      <Dialog
        open={selectedJob !== null || loadingDetail}
        onOpenChange={(open) => {
          if (!open) setSelectedJob(null);
        }}
      >
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          {selectedJob ? (
            <>
              <DialogHeader>
                <DialogTitle>{selectedJob.title}</DialogTitle>
                <DialogDescription>
                  {[selectedJob.company, selectedJob.location].filter(Boolean).join(' · ') ||
                    'Extracted must-have and nice-to-have requirements.'}
                </DialogDescription>
              </DialogHeader>
              {selectedJob.privacy ? (
                <PrivacyShield
                  redactions={selectedJob.privacy.redactions}
                  loadReport={() => {
                    if (!selectedJob.privacy) {
                      return Promise.reject(new Error('Privacy report unavailable.'));
                    }
                    return Promise.resolve(selectedJob.privacy);
                  }}
                />
              ) : null}
              <div className="space-y-4">
                {(['must_have', 'nice_to_have'] as const).map((prio) => {
                  const group = selectedJob.requirements.filter((r) => r.priority === prio);
                  if (group.length === 0) return null;
                  return (
                    <div key={prio} className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                        {prio === 'must_have' ? 'Must-Have' : 'Nice-to-Have'} ({group.length})
                      </h3>
                      <ul className="space-y-1.5">
                        {group.map((req) => (
                          <li
                            key={req.id}
                            className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 py-2 text-sm text-[var(--color-text)]"
                          >
                            {req.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="py-6 text-center text-sm text-[var(--color-text-secondary)]">
              Loading job details…
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
