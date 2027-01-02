'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Briefcase, Building2, ExternalLink, Globe, MapPin, Search, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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

import { Tip } from '@/components/onboarding/tip';
import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { PrivacyShield } from '@/components/privacy-shield';
import {
  createJob,
  deleteJob,
  JOB_LIMITS,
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

function Message({
  kind,
  children,
}: {
  kind: 'error' | 'success';
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={
        kind === 'error'
          ? 'rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger)]'
          : 'rounded-[var(--radius-md)] border border-[var(--color-success)]/30 bg-[var(--color-success-soft)] px-4 py-3 text-sm text-[var(--color-success)] [overflow-wrap:anywhere]'
      }
    >
      {children}
    </div>
  );
}

/** Values that came from a fetched page, so that the next fetch can replace them. */
const NOTHING_FETCHED = { title: '', company: '', location: '', description: '' };

export default function JobsPage(): React.ReactElement {
  const t = useTranslations('PageAppJobs');
  const [jobs, setJobs] = React.useState<JobPostingSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState('');
  // The search that the listed jobs belong to. It lags behind `query` while results load.
  const [shownQuery, setShownQuery] = React.useState('');
  const [importTab, setImportTab] = React.useState<'paste' | 'url'>('paste');

  const [urlInput, setUrlInput] = React.useState('');
  const [fetchedUrl, setFetchedUrl] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState('');
  const [company, setCompany] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [description, setDescription] = React.useState('');

  const [fetchingUrl, setFetchingUrl] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [fetchError, setFetchError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [openError, setOpenError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [fetchNotice, setFetchNotice] = React.useState<string | null>(null);

  const [selectedJob, setSelectedJob] = React.useState<JobPostingRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = React.useState(false);
  const { usage, refreshUsage } = useAiUsage();
  const [jobToDelete, setJobToDelete] = React.useState<JobPostingSummary | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  const latestRequest = React.useRef(0);
  const latestDetail = React.useRef(0);
  const fetched = React.useRef(NOTHING_FETCHED);
  const descriptionRef = React.useRef<HTMLTextAreaElement>(null);
  const saveButtonRef = React.useRef<HTMLButtonElement>(null);
  const deleteButtonRef = React.useRef<HTMLButtonElement>(null);
  const libraryHeadingRef = React.useRef<HTMLHeadingElement>(null);
  // The dialogs have no trigger element, so remember where the focus goes when they close.
  const focusAfterDialog = React.useRef<HTMLElement | null>(null);

  const refresh = React.useCallback(async (search?: string): Promise<void> => {
    const requestId = ++latestRequest.current;
    const isLatest = (): boolean => requestId === latestRequest.current;
    setLoading(true);
    try {
      const items = await listJobs(search);
      // A slow answer to an earlier search must not replace newer results.
      if (!isLatest()) return;
      setJobs(items);
      setShownQuery(search?.trim() ?? '');
      setLoadError(null);
    } catch (err: unknown) {
      if (!isLatest()) return;
      setLoadError(err instanceof JobApiError ? err.message : t('unableToLoadSavedJobs'));
    } finally {
      if (isLatest()) setLoading(false);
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

  // Buttons lose the focus while they are disabled, so give it back after a failure.
  React.useEffect(() => {
    if (!saving && saveError) saveButtonRef.current?.focus();
  }, [saving, saveError]);
  React.useEffect(() => {
    if (!deleting && deleteError) deleteButtonRef.current?.focus();
  }, [deleting, deleteError]);

  async function handleFetchUrl(): Promise<void> {
    if (!urlInput.trim()) return;
    setFetchingUrl(true);
    setFetchNotice(null);
    setFetchError(null);
    setSaveError(null);
    setNotice(null);
    try {
      const result = await fetchJobUrl(urlInput.trim());
      setFetchedUrl(result.final_url);
      const next = {
        title: result.title ?? '',
        company: result.company ?? '',
        location: result.location ?? '',
        description: result.description,
      };
      const previous = fetched.current;
      fetched.current = next;
      // Keep what the user typed, but not what an earlier page filled in.
      const fill = (key: 'title' | 'company' | 'location') => (current: string) =>
        !current.trim() || current === previous[key] ? next[key] : current;
      setTitle(fill('title'));
      setCompany(fill('company'));
      setLocation(fill('location'));
      setDescription(next.description);
      setFetchNotice(t('jobTextFetchedAndCleanedReview'));
    } catch (err: unknown) {
      setFetchError(err instanceof JobApiError ? err.message : t('couldNotFetchThatJobUrl'));
    } finally {
      setFetchingUrl(false);
    }
  }

  function handleUrlChange(value: string): void {
    setUrlInput(value);
    setFetchError(null);
    if (fetchedUrl === null) return;
    // The fetched text belongs to the previous link.
    const previous = fetched.current;
    fetched.current = NOTHING_FETCHED;
    setFetchedUrl(null);
    setFetchNotice(null);
    const clear = (key: keyof typeof NOTHING_FETCHED) => (current: string) =>
      current === previous[key] ? '' : current;
    setTitle(clear('title'));
    setCompany(clear('company'));
    setLocation(clear('location'));
    setDescription(clear('description'));
  }

  async function handleSaveJob(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!description.trim() && !urlInput.trim()) return;
    setSaving(true);
    setFetchNotice(null);
    setSaveError(null);
    setFetchError(null);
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
      fetched.current = NOTHING_FETCHED;
      const count = created.requirements.length;
      setNotice(t('savedTitleWithCountExtractedCount', { title: created.title, count }));
      focusAfterDialog.current = descriptionRef.current;
      setSelectedJob(created);
      // Clear the search, or the new job could be hidden by it.
      setQuery('');
      void refresh();
    } catch (err: unknown) {
      setSaveError(err instanceof JobApiError ? err.message : t('couldNotSaveJobPosting'));
    } finally {
      setSaving(false);
      refreshUsage();
    }
  }

  async function handleDelete(): Promise<void> {
    if (!jobToDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteJob(jobToDelete.id);
    } catch (err: unknown) {
      // Already gone, for example deleted in another tab.
      if (!(err instanceof JobApiError && err.status === 404)) {
        setDeleteError(err instanceof JobApiError ? err.message : t('couldNotDeleteJobPosting'));
        setDeleting(false);
        return;
      }
    }
    setJobs((prev) => prev.filter((item) => item.id !== jobToDelete.id));
    focusAfterDialog.current = libraryHeadingRef.current;
    setDeleting(false);
    setJobToDelete(null);
  }

  async function handleOpenJob(jobId: string): Promise<void> {
    const requestId = ++latestDetail.current;
    setLoadingDetail(true);
    setOpenError(null);
    try {
      const detail = await getJob(jobId);
      if (requestId === latestDetail.current) setSelectedJob(detail);
    } catch (err: unknown) {
      if (requestId !== latestDetail.current) return;
      setOpenError(err instanceof JobApiError ? err.message : t('couldNotLoadJobDetails'));
    } finally {
      if (requestId === latestDetail.current) setLoadingDetail(false);
    }
  }

  function closeDetails(): void {
    latestDetail.current += 1;
    setLoadingDetail(false);
    setOpenError(null);
    setSelectedJob(null);
  }

  function restoreFocus(event: Event): void {
    event.preventDefault();
    focusAfterDialog.current?.focus();
  }

  const descriptionTooLong = description.trim().length > JOB_LIMITS.description;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
          {t('jobs')}
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          {t('importTargetJobDescriptionsByPasting')}
        </p>
        <AiUsageNote usage={usage} whenEmpty={t('requirementExtractionStillWorksWithoutAi')} />
      </div>

      <Tip id="jobs" />

      {/* Import Card */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">{t('importAJob')}</h2>

        <form
          onSubmit={(e) => {
            void handleSaveJob(e);
          }}
        >
          <fieldset disabled={saving} className="min-w-0 space-y-4">
            <Tabs
              value={importTab}
              onValueChange={(val) => {
                setImportTab(val as 'paste' | 'url');
              }}
            >
              <TabsList>
                <TabsTrigger value="paste">{t('pasteText')}</TabsTrigger>
                <TabsTrigger value="url">{t('importFromUrl')}</TabsTrigger>
              </TabsList>

              <TabsContent value="url" className="space-y-3 pt-2">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="min-w-0 flex-1">
                    <Input
                      aria-label={t('jobPostingUrl')}
                      type="url"
                      maxLength={JOB_LIMITS.url}
                      readOnly={fetchingUrl}
                      placeholder={t('httpsCompanyComCareersSeniorEngineer')}
                      leadingIcon={<Globe className="h-4 w-4" aria-hidden="true" />}
                      value={urlInput}
                      onChange={(e) => {
                        handleUrlChange(e.target.value);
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
                    {fetchingUrl ? t('fetching') : t('fetchClean')}
                  </Button>
                </div>
                {fetchError ? <Message kind="error">{fetchError}</Message> : null}
                {fetchNotice ? <Message kind="success">{fetchNotice}</Message> : null}
                <p className="text-xs text-[var(--color-text-secondary)]">
                  {t('publicPagesAreFetchedServerSide')}
                </p>
              </TabsContent>

              <TabsContent value="paste" className="pt-2">
                <p className="text-xs text-[var(--color-text-secondary)]">
                  {t('pasteTheFullJobPostingBelow')}
                </p>
              </TabsContent>
            </Tabs>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="job-title"
                  className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]"
                >
                  {t('title')}
                </label>
                <Input
                  id="job-title"
                  maxLength={JOB_LIMITS.shortText}
                  placeholder={t('eGSeniorBackendEngineer')}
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
                  {t('company')}
                </label>
                <Input
                  id="job-company"
                  maxLength={JOB_LIMITS.shortText}
                  placeholder={t('eGContoso')}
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
                  {t('location')}
                </label>
                <Input
                  id="job-location"
                  maxLength={JOB_LIMITS.shortText}
                  placeholder={t('eGRemoteLondon')}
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
                {t('jobDescription')}
              </label>
              <Textarea
                id="job-description"
                ref={descriptionRef}
                rows={6}
                placeholder={t('pasteTheJobDescriptionHereOr')}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                }}
              />
            </div>

            {descriptionTooLong ? (
              <Message kind="error">
                {t('thisTextIsTooLongCount', {
                  count: description.trim().length.toLocaleString(),
                  description: JOB_LIMITS.description.toLocaleString(),
                })}
              </Message>
            ) : null}
            {saveError ? <Message kind="error">{saveError}</Message> : null}
            {notice ? <Message kind="success">{notice}</Message> : null}

            <Button
              ref={saveButtonRef}
              type="submit"
              disabled={
                saving ||
                fetchingUrl ||
                descriptionTooLong ||
                (!description.trim() && (importTab !== 'url' || !urlInput.trim()))
              }
            >
              {saving ? t('savingExtracting') : t('saveJob')}
            </Button>
          </fieldset>
        </form>
      </section>

      {/* Job Library */}
      <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            ref={libraryHeadingRef}
            tabIndex={-1}
            className="text-base font-semibold text-[var(--color-text)] focus:outline-none"
          >
            {t('savedJobs')}
          </h2>
          {jobs.length > 0 || query || shownQuery ? (
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-secondary)]"
                aria-hidden="true"
              />
              <Input
                aria-label={t('searchJobs')}
                placeholder={t('searchJobs2')}
                maxLength={JOB_LIMITS.search}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                }}
                className="pl-9"
              />
            </div>
          ) : null}
        </div>

        {loadError ? (
          <div className="space-y-3">
            <Message kind="error">{loadError}</Message>
            <Button
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => {
                void refresh(query).then(() => {
                  libraryHeadingRef.current?.focus();
                });
              }}
            >
              {t('tryAgain')}
            </Button>
          </div>
        ) : null}

        {loadError && jobs.length === 0 ? null : loading && jobs.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">{t('loadingSavedJobs')}</p>
        ) : jobs.length === 0 && shownQuery ? (
          <p className="py-6 text-center text-sm text-[var(--color-text-secondary)]">
            {t('noJobsMatchShownquery', { shownQuery })}
          </p>
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="h-8 w-8" aria-hidden="true" />}
            title={t('noSavedJobsYet')}
            description={t('pasteAJobDescriptionOrImport')}
          />
        ) : (
          <div aria-busy={loading} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {jobs.map((job) => (
              <article
                key={job.id}
                className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        focusAfterDialog.current = e.currentTarget;
                        void handleOpenJob(job.id);
                      }}
                      className="min-w-0 text-left [overflow-wrap:anywhere] text-sm font-semibold text-[var(--color-text)] hover:text-[var(--color-primary)]"
                    >
                      {job.title}
                    </button>
                    <Badge variant="outline" className="shrink-0">
                      {job.source_type === 'url' ? t('url') : t('text')}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-text-secondary)]">
                    {job.company ? (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{job.company}</span>
                      </span>
                    ) : null}
                    {job.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{job.location}</span>
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="secondary">
                      {t('musthavecountMustHave', { mustHaveCount: job.must_have_count })}
                    </Badge>
                    <Badge variant="outline">
                      {t('nicetohavecountNiceToHave', { niceToHaveCount: job.nice_to_have_count })}
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-[var(--color-border)] pt-2.5 text-xs text-[var(--color-text-secondary)]">
                  <span>{t('savedUpdatedat', { updatedAt: formatUpdatedAt(job.updated_at) })}</span>
                  <div className="flex items-center gap-1">
                    <Link
                      href={`/app/jobs/${job.id}/letters`}
                      aria-label={t('lettersForTitle', { title: job.title })}
                      className="rounded p-1.5 font-medium text-[var(--color-primary)] hover:underline"
                    >
                      {t('letters')}
                    </Link>
                    <Link
                      href={`/app/jobs/${job.id}/interview`}
                      aria-label={t('interviewPrepForTitle', { title: job.title })}
                      className="rounded p-1.5 font-medium text-[var(--color-primary)] hover:underline"
                    >
                      {t('interviewPrep')}
                    </Link>
                    {job.source_url ? (
                      <a
                        href={job.source_url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={t('openSourceLinkForTitle', { title: job.title })}
                        className="rounded p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-primary)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={t('deleteTitle', { title: job.title })}
                      className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                      onClick={(e) => {
                        focusAfterDialog.current = e.currentTarget;
                        setDeleteError(null);
                        setJobToDelete(job);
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
        open={selectedJob !== null || loadingDetail || openError !== null}
        onOpenChange={(open) => {
          if (!open) closeDetails();
        }}
      >
        <DialogContent
          className="flex max-h-[85vh] max-w-2xl flex-col gap-4 overflow-hidden"
          onCloseAutoFocus={restoreFocus}
        >
          {selectedJob ? (
            <>
              <DialogHeader className="pr-8 [overflow-wrap:anywhere]">
                <DialogTitle>{selectedJob.title}</DialogTitle>
                <DialogDescription>
                  {[selectedJob.company, selectedJob.location].filter(Boolean).join(' · ') ||
                    t('extractedMustHaveAndNiceTo')}
                </DialogDescription>
              </DialogHeader>
              {selectedJob.privacy ? (
                <div>
                  <PrivacyShield
                    redactions={selectedJob.privacy.redactions}
                    loadReport={() => {
                      if (!selectedJob.privacy) {
                        return Promise.reject(new Error(t('privacyReportUnavailable')));
                      }
                      return Promise.resolve(selectedJob.privacy);
                    }}
                  />
                </div>
              ) : null}
              <div
                role="region"
                aria-label={t('requirements')}
                tabIndex={0}
                className="min-h-0 space-y-4 overflow-y-auto focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
              >
                {selectedJob.requirements.length === 0 ? (
                  <p className="text-sm text-[var(--color-text-secondary)]">
                    {t('noRequirementsWereFoundInThis')}
                  </p>
                ) : null}
                {(['must_have', 'nice_to_have'] as const).map((prio) => {
                  const group = selectedJob.requirements.filter((r) => r.priority === prio);
                  if (group.length === 0) return null;
                  return (
                    <div key={prio} className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                        {prio === 'must_have' ? t('mustHave') : t('niceToHave')} ({group.length})
                      </h3>
                      <ul className="space-y-1.5">
                        {group.map((req) => (
                          <li
                            key={req.id}
                            className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 py-2 text-sm text-[var(--color-text)] [overflow-wrap:anywhere]"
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
            <>
              <DialogTitle className="sr-only">{t('jobDetails')}</DialogTitle>
              {openError ? (
                <div className="pt-8">
                  <Message kind="error">{openError}</Message>
                </div>
              ) : (
                <DialogDescription className="py-6 text-center">
                  {t('loadingJobDetails')}
                </DialogDescription>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={jobToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setJobToDelete(null);
        }}
      >
        <DialogContent onCloseAutoFocus={restoreFocus}>
          <DialogHeader className="pr-8 [overflow-wrap:anywhere]">
            <DialogTitle>{t('deleteThisJob')}</DialogTitle>
            <DialogDescription>
              {t('titleItsMatchRadarResultsIts', { title: jobToDelete?.title ?? '' })}
            </DialogDescription>
          </DialogHeader>
          {deleteError ? (
            <div className="mt-4">
              <Message kind="error">{deleteError}</Message>
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={deleting}
              onClick={() => {
                setJobToDelete(null);
              }}
            >
              {t('cancel')}
            </Button>
            <Button
              ref={deleteButtonRef}
              variant="destructive"
              disabled={deleting}
              onClick={() => {
                void handleDelete();
              }}
            >
              {deleting ? t('deleting') : t('deleteJob')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
