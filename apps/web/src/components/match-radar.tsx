'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  Crosshair,
  MinusCircle,
  Radar,
  RefreshCw,
} from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@resumeai/ui';

import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { GapCoach } from '@/components/gap-coach';
import { PrivacyShield } from '@/components/privacy-shield';
import {
  getMatchAnalysis,
  JobApiError,
  listJobs,
  runMatchRadar,
  type JobPostingSummary,
  type MatchAnalysis,
  type MatchEvidenceItem,
  type RequirementMatchResult,
  type RequirementPriority,
  type RequirementStatus,
} from '@/lib/jobs-api';
import type { ResumeDocument } from '@/lib/resumes-api';

interface MatchRadarPanelProps {
  resumeId: string;
  currentResumeVersion?: number;
  /** The editor holds changes that are not saved yet. */
  hasUnsavedEdits?: boolean;
  selectedJobId: string;
  onSelectJob: (jobId: string) => void;
  /** Saves the edits. Resolves to false when that fails. */
  onBeforeRun?: () => Promise<boolean>;
  onJumpToEvidence: (evidence: MatchEvidenceItem) => void;
  /** The resume in the editor, which Gap Coach adds bullets to. */
  doc: ResumeDocument;
  onChangeDoc: (doc: ResumeDocument) => void;
}

type StatusFilter = 'all' | RequirementStatus;
type PriorityFilter = 'all' | RequirementPriority;

function scoreVariant(score: number): 'success' | 'warning' | 'danger' {
  if (score >= 70) return 'success';
  if (score >= 40) return 'warning';
  return 'danger';
}

function StatusChip({ status }: { status: RequirementStatus }): React.ReactElement {
  if (status === 'met') {
    return (
      <Badge variant="success" className="shrink-0 gap-1">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Met
      </Badge>
    );
  }
  if (status === 'partial') {
    return (
      <Badge variant="warning" className="shrink-0 gap-1">
        <MinusCircle className="h-3 w-3" aria-hidden="true" />
        Partial
      </Badge>
    );
  }
  return (
    <Badge variant="danger" className="shrink-0 gap-1">
      <AlertCircle className="h-3 w-3" aria-hidden="true" />
      Missing
    </Badge>
  );
}

function ErrorMessage({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <div
      role="alert"
      className="rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger)]"
    >
      {children}
    </div>
  );
}

function RequirementGroup({
  title,
  items,
  onJumpToEvidence,
  onCoach,
}: {
  title: string;
  items: RequirementMatchResult[];
  onJumpToEvidence: (evidence: MatchEvidenceItem) => void;
  onCoach: (requirement: RequirementMatchResult, button: HTMLElement) => void;
}): React.ReactElement | null {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
        {title} ({items.length})
      </h3>
      <ul className="space-y-2.5">
        {items.map((req) => (
          <li
            key={req.requirement_id}
            className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 text-sm font-medium text-[var(--color-text)] [overflow-wrap:anywhere]">
                {req.text}
              </p>
              <StatusChip status={req.status} />
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
              {req.reason}
            </p>
            {req.evidence.length > 0 ? (
              <div className="space-y-1.5 pt-1">
                {req.evidence.map((ev) => (
                  <button
                    key={`${req.requirement_id}-${ev.chunk_id}`}
                    type="button"
                    onClick={() => {
                      onJumpToEvidence(ev);
                    }}
                    className="group flex w-full items-start justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-2 text-left transition-colors hover:border-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-primary)] [overflow-wrap:anywhere]">
                        <Crosshair className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {ev.label}
                      </span>
                      <p className="line-clamp-2 text-xs text-[var(--color-text)]">
                        &ldquo;{ev.snippet}&rdquo;
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-medium text-[var(--color-text-secondary)]">
                      {Math.round(ev.similarity * 100)}%
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            {req.status === 'missing' ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`I have done this: ${req.text}`}
                onClick={(e) => {
                  onCoach(req, e.currentTarget);
                }}
              >
                I have done this
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MatchRadarPanel({
  resumeId,
  currentResumeVersion,
  hasUnsavedEdits = false,
  selectedJobId,
  onSelectJob,
  onBeforeRun,
  onJumpToEvidence,
  doc,
  onChangeDoc,
}: MatchRadarPanelProps): React.ReactElement {
  const { usage, refreshUsage } = useAiUsage();
  const [jobs, setJobs] = React.useState<JobPostingSummary[]>([]);
  // Kept per job, so that a slow answer can never show under another job.
  const [results, setResults] = React.useState<Record<string, MatchAnalysis | null>>({});
  const [errors, setErrors] = React.useState<Record<string, string | null>>({});
  const [runningJobs, setRunningJobs] = React.useState<string[]>([]);
  const [coached, setCoached] = React.useState<RequirementMatchResult | null>(null);
  const runButtonRef = React.useRef<HTMLButtonElement>(null);
  const focusAfterCoach = React.useRef<HTMLElement | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [loadingJobs, setLoadingJobs] = React.useState(true);
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = React.useState<PriorityFilter>('all');

  // The chosen job may have been deleted since.
  const jobId = jobs.some((job) => job.id === selectedJobId) ? selectedJobId : (jobs[0]?.id ?? '');
  const analysis = results[jobId] ?? null;
  const error = errors[jobId] ?? null;
  const running = runningJobs.includes(jobId);
  const loadingResult = Boolean(jobId) && !(jobId in results);

  const loadJobs = React.useCallback(async (): Promise<void> => {
    setLoadingJobs(true);
    try {
      const items = await listJobs();
      setJobs(items);
      setLoadError(null);
    } catch (err: unknown) {
      setLoadError(err instanceof JobApiError ? err.message : 'Unable to load saved jobs.');
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  React.useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  // Load the saved analysis of the job, unless there is already a result for it.
  React.useEffect(() => {
    if (!jobId) return;
    const keep = (saved: MatchAnalysis | null): void => {
      setResults((prev) => (jobId in prev ? prev : { ...prev, [jobId]: saved }));
    };
    getMatchAnalysis(jobId, resumeId).then(keep, (err: unknown) => {
      keep(null);
      // 404 only means that this job was not analysed yet.
      if (err instanceof JobApiError && err.status === 404) return;
      setErrors((prev) => ({ ...prev, [jobId]: 'Could not load the saved result for this job.' }));
    });
  }, [jobId, resumeId]);

  async function handleRunMatch(): Promise<void> {
    if (!jobId || running) return;
    setRunningJobs((prev) => [...prev, jobId]);
    setErrors((prev) => ({ ...prev, [jobId]: null }));
    try {
      // Score what the user sees, including edits that are not saved yet.
      if (onBeforeRun && !(await onBeforeRun())) {
        const message = 'Your latest changes could not be saved, so the match was not run.';
        setErrors((prev) => ({ ...prev, [jobId]: message }));
        return;
      }
      const result = await runMatchRadar(jobId, resumeId);
      setResults((prev) => ({ ...prev, [jobId]: result }));
    } catch (err: unknown) {
      const message = err instanceof JobApiError ? err.message : 'Unable to run Match Radar.';
      setErrors((prev) => ({ ...prev, [jobId]: message }));
    } finally {
      setRunningJobs((prev) => prev.filter((id) => id !== jobId));
      refreshUsage();
    }
  }

  function handleCoach(requirement: RequirementMatchResult, button: HTMLElement): void {
    focusAfterCoach.current = button;
    setCoached(requirement);
  }

  const filtered = React.useMemo(() => {
    if (!analysis) return [];
    return analysis.requirements.filter((req) => {
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && req.priority !== priorityFilter) return false;
      return true;
    });
  }, [analysis, statusFilter, priorityFilter]);

  const mustHaves = filtered.filter((r) => r.priority === 'must_have');
  const niceToHaves = filtered.filter((r) => r.priority === 'nice_to_have');

  const statusCounts = React.useMemo(() => {
    const reqs = analysis?.requirements ?? [];
    return {
      all: reqs.length,
      met: reqs.filter((r) => r.status === 'met').length,
      partial: reqs.filter((r) => r.status === 'partial').length,
      missing: reqs.filter((r) => r.status === 'missing').length,
    };
  }, [analysis]);

  return (
    <section
      aria-label="Match Radar"
      className="flex max-h-[80vh] flex-col gap-4 overflow-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radar className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--color-text)]">Match Radar</h2>
        </div>
        <Link
          href="/app/jobs"
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
        >
          Manage Jobs
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {loadingJobs ? (
        <p className="text-sm text-[var(--color-text-secondary)]">Loading saved jobs…</p>
      ) : loadError ? (
        <div className="space-y-3">
          <ErrorMessage>{loadError}</ErrorMessage>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void loadJobs();
            }}
          >
            Try again
          </Button>
        </div>
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-7 w-7" aria-hidden="true" />}
          title="No target jobs saved"
          description="Save a job description to see must-have and nice-to-have match coverage with clickable evidence."
          action={
            <Button asChild size="sm">
              <Link href="/app/jobs">Import a Job</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="min-w-0 flex-1">
              <Select
                value={jobId}
                onValueChange={(next) => {
                  onSelectJob(next);
                }}
              >
                <SelectTrigger
                  aria-label="Target job posting"
                  className="[&>span]:min-w-0 [&>span]:truncate [&>span]:text-left"
                >
                  <SelectValue placeholder="Choose a saved job…" />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg">
                  {jobs.map((job) => (
                    <SelectItem key={job.id} value={job.id} className="[overflow-wrap:anywhere]">
                      {job.company ? `${job.title} — ${job.company}` : job.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              ref={runButtonRef}
              type="button"
              size="sm"
              variant="primary"
              disabled={!jobId}
              // Not `disabled`: that would drop the keyboard focus.
              aria-disabled={running}
              onClick={() => {
                void handleRunMatch();
              }}
              className={`shrink-0 ${running ? 'cursor-wait opacity-60' : ''}`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {running ? 'Analyzing…' : analysis ? 'Re-run Match' : 'Run Match Radar'}
            </Button>
          </div>

          <AiUsageNote usage={usage} whenEmpty="Match Radar still works without AI." />

          {error ? <ErrorMessage>{error}</ErrorMessage> : null}

          <p role="status" className="sr-only">
            {running ? 'Analyzing…' : analysis ? `Match score ${String(analysis.score)}%` : ''}
          </p>

          {loadingResult ? (
            <p className="text-sm text-[var(--color-text-secondary)]">Loading saved result…</p>
          ) : !analysis ? (
            <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)] p-6 text-center text-sm text-[var(--color-text-secondary)]">
              Run Match Radar to score this resume against the selected job&apos;s must-have and
              nice-to-have requirements.
            </p>
          ) : (
            <div className="space-y-4">
              {/* Score Card */}
              <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-4">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">
                      Match Score
                    </p>
                    <p
                      data-testid="match-radar-score"
                      className="text-3xl font-bold tracking-tight text-[var(--color-text)]"
                    >
                      {analysis.score}%
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5 text-[11px]">
                    <Badge variant="success">
                      {analysis.counts.must_have_met + analysis.counts.nice_to_have_met} met
                    </Badge>
                    <Badge variant="warning">
                      {analysis.counts.must_have_partial + analysis.counts.nice_to_have_partial}{' '}
                      partial
                    </Badge>
                    <Badge variant="danger">
                      {analysis.counts.must_have_missing + analysis.counts.nice_to_have_missing}{' '}
                      missing
                    </Badge>
                  </div>
                </div>
                <Progress
                  aria-label="Overall match score"
                  value={analysis.score}
                  variant={scoreVariant(analysis.score)}
                  className="bg-[var(--color-border)]"
                />
                {hasUnsavedEdits ||
                (currentResumeVersion !== undefined &&
                  analysis.resume_version !== currentResumeVersion) ? (
                  <p
                    role="status"
                    className="rounded-[var(--radius-sm)] border border-[var(--color-gold)]/50 bg-[var(--color-gold)]/15 px-2.5 py-1.5 text-xs text-[var(--color-text)]"
                  >
                    Resume updated since this analysis (v{analysis.resume_version}) — re-run Match
                    Radar to refresh.
                  </p>
                ) : null}
                {!analysis.used_llm ? (
                  <p
                    role="note"
                    className="rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] px-2.5 py-1.5 text-xs text-[var(--color-text-secondary)]"
                  >
                    This result was made without AI, by comparing keywords and similar wording. It
                    is less exact than an AI check.
                  </p>
                ) : null}
                <p className="text-xs leading-relaxed text-[var(--color-text)] [overflow-wrap:anywhere]">
                  {analysis.explanation}
                </p>
                {analysis.privacy ? (
                  <PrivacyShield
                    redactions={analysis.privacy.redactions}
                    loadReport={() => {
                      if (!analysis.privacy) {
                        return Promise.reject(new Error('Privacy report unavailable.'));
                      }
                      return Promise.resolve(analysis.privacy);
                    }}
                  />
                ) : null}
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
                  {(['all', 'met', 'partial', 'missing'] as const).map((statusKey) => (
                    <Button
                      key={statusKey}
                      type="button"
                      size="sm"
                      variant={statusFilter === statusKey ? 'primary' : 'outline'}
                      aria-pressed={statusFilter === statusKey}
                      onClick={() => {
                        setStatusFilter(statusKey);
                      }}
                    >
                      {statusKey === 'all'
                        ? `All (${String(statusCounts.all)})`
                        : statusKey === 'met'
                          ? `Met (${String(statusCounts.met)})`
                          : statusKey === 'partial'
                            ? `Partial (${String(statusCounts.partial)})`
                            : `Missing (${String(statusCounts.missing)})`}
                    </Button>
                  ))}
                </div>
                <div
                  role="group"
                  aria-label="Filter by priority"
                  className="flex flex-wrap gap-1.5"
                >
                  {(
                    [
                      ['all', 'All types'],
                      ['must_have', 'Must-have'],
                      ['nice_to_have', 'Nice-to-have'],
                    ] as const
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant={priorityFilter === key ? 'secondary' : 'ghost'}
                      aria-pressed={priorityFilter === key}
                      onClick={() => {
                        setPriorityFilter(key);
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Grouped Requirements */}
              {filtered.length === 0 ? (
                <p className="py-4 text-center text-sm text-[var(--color-text-secondary)]">
                  {analysis.requirements.length === 0
                    ? 'No requirements were found in this job description.'
                    : 'No requirements match the selected filters.'}
                </p>
              ) : (
                <div className="space-y-4">
                  <RequirementGroup
                    title="Must-Have Requirements"
                    items={mustHaves}
                    onJumpToEvidence={onJumpToEvidence}
                    onCoach={handleCoach}
                  />
                  <RequirementGroup
                    title="Nice-to-Have Requirements"
                    items={niceToHaves}
                    onJumpToEvidence={onJumpToEvidence}
                    onCoach={handleCoach}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}
      {coached ? (
        <GapCoach
          requirement={{ id: coached.requirement_id, text: coached.text }}
          jobId={jobId}
          doc={doc}
          onChangeDoc={onChangeDoc}
          onReturnFocus={() => {
            focusAfterCoach.current?.focus();
          }}
          onRerun={() => {
            // Shows the progress, which is at the top of the panel.
            focusAfterCoach.current = runButtonRef.current;
            void handleRunMatch();
          }}
          onClose={() => {
            setCoached(null);
          }}
        />
      ) : null}
    </section>
  );
}
