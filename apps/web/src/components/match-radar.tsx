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

import { PrivacyShield } from '@/components/privacy-shield';
import {
  getMatchAnalysis,
  JobApiError,
  listJobs,
  runMatchRadar,
  type JobPostingSummary,
  type MatchAnalysis,
  type RequirementMatchResult,
  type RequirementPriority,
  type RequirementStatus,
} from '@/lib/jobs-api';

interface MatchRadarPanelProps {
  resumeId: string;
  currentResumeVersion?: number;
  onJumpToEvidence: (fieldPath: string) => void;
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

function RequirementGroup({
  title,
  items,
  onJumpToEvidence,
}: {
  title: string;
  items: RequirementMatchResult[];
  onJumpToEvidence: (fieldPath: string) => void;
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
              <p className="text-sm font-medium text-[var(--color-text)]">{req.text}</p>
              <StatusChip status={req.status} />
            </div>
            <p className="text-xs text-[var(--color-text-secondary)]">{req.reason}</p>
            {req.evidence.length > 0 ? (
              <div className="space-y-1.5 pt-1">
                {req.evidence.map((ev) => (
                  <button
                    key={`${req.requirement_id}-${ev.chunk_id}`}
                    type="button"
                    onClick={() => {
                      onJumpToEvidence(ev.field_path);
                    }}
                    className="group flex w-full items-start justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-2 text-left transition-colors hover:border-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-primary)]">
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
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MatchRadarPanel({
  resumeId,
  currentResumeVersion,
  onJumpToEvidence,
}: MatchRadarPanelProps): React.ReactElement {
  const [jobs, setJobs] = React.useState<JobPostingSummary[]>([]);
  const [selectedJobId, setSelectedJobId] = React.useState<string>('');
  const [analysis, setAnalysis] = React.useState<MatchAnalysis | null>(null);
  const [loadingJobs, setLoadingJobs] = React.useState(true);
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = React.useState<PriorityFilter>('all');

  React.useEffect(() => {
    let active = true;
    setLoadingJobs(true);
    listJobs()
      .then((items) => {
        if (!active) return;
        setJobs(items);
        if (items.length > 0 && items[0]) {
          setSelectedJobId((prev) => prev || items[0]?.id || '');
        }
      })
      .catch(() => {
        // Silently ignore when unauthenticated/offline so editor stays usable.
      })
      .finally(() => {
        if (active) setLoadingJobs(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load any previously saved match analysis when target job changes.
  React.useEffect(() => {
    if (!selectedJobId) {
      setAnalysis(null);
      return;
    }
    let active = true;
    getMatchAnalysis(selectedJobId, resumeId)
      .then((saved) => {
        if (active) setAnalysis(saved);
      })
      .catch(() => {
        if (active) setAnalysis(null);
      });
    return () => {
      active = false;
    };
  }, [selectedJobId, resumeId]);

  async function handleRunMatch(): Promise<void> {
    if (!selectedJobId) return;
    setRunning(true);
    setError(null);
    try {
      const result = await runMatchRadar(selectedJobId, resumeId);
      setAnalysis(result);
    } catch (err: unknown) {
      setError(err instanceof JobApiError ? err.message : 'Unable to run Match Radar.');
    } finally {
      setRunning(false);
    }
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
              <Select value={selectedJobId} onValueChange={setSelectedJobId}>
                <SelectTrigger aria-label="Target job posting">
                  <SelectValue placeholder="Choose a saved job…" />
                </SelectTrigger>
                <SelectContent>
                  {jobs.map((job) => (
                    <SelectItem key={job.id} value={job.id}>
                      {job.company ? `${job.title} — ${job.company}` : job.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!selectedJobId || running}
              onClick={() => {
                void handleRunMatch();
              }}
              className="shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {running ? 'Analyzing…' : analysis ? 'Re-run Match' : 'Run Match Radar'}
            </Button>
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger)]"
            >
              {error}
            </div>
          ) : null}

          {!analysis ? (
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
                />
                {currentResumeVersion !== undefined &&
                analysis.resume_version !== currentResumeVersion ? (
                  <p
                    role="status"
                    className="rounded-[var(--radius-sm)] border border-[var(--color-gold)]/50 bg-[var(--color-gold)]/15 px-2.5 py-1.5 text-xs text-[var(--color-text)]"
                  >
                    Resume updated (v{currentResumeVersion}) since this analysis (v
                    {analysis.resume_version}) — re-run Match Radar to refresh.
                  </p>
                ) : null}
                <p className="text-xs leading-relaxed text-[var(--color-text)]">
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
                  No requirements match the selected filters.
                </p>
              ) : (
                <div className="space-y-4">
                  <RequirementGroup
                    title="Must-Have Requirements"
                    items={mustHaves}
                    onJumpToEvidence={onJumpToEvidence}
                  />
                  <RequirementGroup
                    title="Nice-to-Have Requirements"
                    items={niceToHaves}
                    onJumpToEvidence={onJumpToEvidence}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
