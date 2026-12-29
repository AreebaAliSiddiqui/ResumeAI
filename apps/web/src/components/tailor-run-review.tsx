'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Textarea } from '@resumeai/ui';

import { TailorApiError } from '@/lib/tailor-api';
import {
  applyTailorDecision,
  getTailorRun,
  retrySemanticCheck,
  retryTailorRun,
  saveTailorRun,
  type DecisionAction,
  type TailorProposal,
  type TailorRun,
} from '@/lib/tailor-runs-api';

interface TailorRunReviewProps {
  runId: string;
}

const SECTION_LABELS: Record<string, string> = {
  basics: 'Summary',
  work: 'Experience',
  projects: 'Projects',
  volunteer: 'Volunteer',
};

function stripInlineHtml(text: string): string {
  return text.replace(/<[^>]+>/g, '');
}

function decisionLabel(decision: TailorProposal['decision']): string {
  switch (decision) {
    case 'accepted':
      return 'Accepted';
    case 'edited':
      return 'Edited';
    case 'rejected':
      return 'Rejected';
    default:
      return 'Pending';
  }
}

export function TailorRunReview({ runId }: TailorRunReviewProps) {
  const [run, setRun] = useState<TailorRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftsById, setDraftsById] = useState<Record<string, string>>({});
  const [hoveredChipKey, setHoveredChipKey] = useState<string | null>(null);
  const [pinnedChipKey, setPinnedChipKey] = useState<string | null>(null);
  const [savedResumeId, setSavedResumeId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await getTailorRun(runId);
      setRun(data);
      if (data.saved_resume_id) {
        setSavedResumeId(data.saved_resume_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load tailor run.');
    } finally {
      setLoading(false);
    }
  }, [runId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  // Poll automatically while queued or processing so users don't have to reload.
  useEffect(() => {
    if (!run || (run.status !== 'queued' && run.status !== 'processing')) {
      return;
    }
    const timer = window.setInterval(() => {
      void load();
    }, 2000);
    return () => {
      window.clearInterval(timer);
    };
  }, [run, load]);

  const sendDecision = useCallback(
    async (action: DecisionAction, targetId?: string, editedText?: string) => {
      if (!run) return;
      setBusy(true);
      setError(null);
      try {
        const updated = await applyTailorDecision(run.id, {
          revision: run.revision,
          action,
          ...(targetId ? { target_id: targetId } : {}),
          ...(editedText !== undefined ? { edited_text: editedText } : {}),
        });
        setRun(updated);
        if (action === 'edit' && targetId) {
          setEditingId(null);
          setDraftsById((prev) =>
            Object.fromEntries(Object.entries(prev).filter(([key]) => key !== targetId)),
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Action failed. Please try again.');
        if (err instanceof TailorApiError && err.status === 409) {
          void load();
        }
      } finally {
        setBusy(false);
      }
    },
    [run, load],
  );

  const handleRetrySemantic = useCallback(
    async (targetId: string) => {
      if (!run) return;
      setBusy(true);
      setError(null);
      try {
        const updated = await retrySemanticCheck(run.id, {
          revision: run.revision,
          target_id: targetId,
        });
        setRun(updated);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not retry verification.');
        if (err instanceof TailorApiError && err.status === 409) {
          void load();
        }
      } finally {
        setBusy(false);
      }
    },
    [run, load],
  );

  const handleRetryRun = useCallback(async () => {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await retryTailorRun(run.id);
      setRun(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not retry tailor run.');
    } finally {
      setBusy(false);
    }
  }, [run]);

  const handleSave = useCallback(async () => {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      const res = await saveTailorRun(run.id, { revision: run.revision });
      setSavedResumeId(res.saved_resume_id);
      // Reload so run.revision stays in sync for any subsequent actions.
      const refreshed = await getTailorRun(run.id);
      setRun(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resolve remaining items before saving.');
      if (err instanceof TailorApiError && err.status === 409) {
        void load();
      }
    } finally {
      setBusy(false);
    }
  }, [run, load]);

  const grouped = useMemo(() => {
    const groups = new Map<string, TailorProposal[]>();
    for (const prop of run?.proposals ?? []) {
      const key = prop.section || 'other';
      const list = groups.get(key) ?? [];
      list.push(prop);
      groups.set(key, list);
    }
    return Array.from(groups.entries());
  }, [run?.proposals]);

  if (loading) {
    return (
      <section aria-label="Tailor run review" className="mx-auto max-w-6xl p-4 sm:p-6">
        <p className="text-sm text-[var(--color-text-secondary)]">Loading tailor run…</p>
      </section>
    );
  }

  if (!run) {
    return (
      <section aria-label="Tailor run review" className="mx-auto max-w-6xl p-4 sm:p-6">
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {error ?? 'Tailor run not found.'}
        </p>
      </section>
    );
  }

  const isCompleted = run.status === 'completed';
  const canSave =
    isCompleted &&
    run.counts.pending === 0 &&
    run.counts.unverified === 0 &&
    run.counts.flagged_unconfirmed === 0 &&
    !busy;

  return (
    <section
      aria-label="Tailor run review"
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-6"
    >
      <header className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold text-[var(--color-text)]">Tailor diff review</h1>
            <Link
              href="/app/tailor/runs"
              className="text-xs font-medium text-[var(--color-text-secondary)] underline"
            >
              New tailor run
            </Link>
          </div>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {run.counts.accepted} accepted · {run.counts.edited} edited · {run.counts.rejected}{' '}
            rejected · {run.counts.pending} pending
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy || !isCompleted || run.counts.pending === 0}
            onClick={() => void sendDecision('accept_all')}
          >
            Accept all
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy || !isCompleted || run.proposals.length === 0}
            onClick={() => void sendDecision('reject_all')}
          >
            Reject all
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !isCompleted || !run.can_undo}
            onClick={() => void sendDecision('undo')}
          >
            Undo
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[var(--color-text-secondary)]" data-testid="save-counts">
              Pending: {run.counts.pending} · Flagged: {run.counts.flagged_unconfirmed} ·
              Unverified: {run.counts.unverified}
            </span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!canSave}
              onClick={() => void handleSave()}
            >
              Save tailored resume
            </Button>
          </div>
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-[var(--color-danger)] bg-[var(--color-danger-soft)] p-3 text-sm text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}

      {savedResumeId ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--color-success)] bg-[var(--color-success-soft)] p-3 text-sm text-[var(--color-success)]"
        >
          <span>Saved as a new resume without changing the original.</span>
          <Link
            href={`/app/resumes/${encodeURIComponent(savedResumeId)}`}
            className="font-medium underline"
          >
            Open &amp; export resume
          </Link>
        </div>
      ) : null}

      {run.status === 'queued' || run.status === 'processing' ? (
        <p className="text-sm text-[var(--color-text-secondary)]">
          Tailoring proposals are being generated ({run.status})…
        </p>
      ) : null}

      {run.status === 'failed' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--color-danger)] bg-[var(--color-danger-soft)] p-3 text-sm text-[var(--color-danger)]">
          <span role="alert">{run.error_message ?? 'Tailor run failed.'}</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void handleRetryRun()}
          >
            Retry run
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-6">
        {grouped.map(([section, items]) => (
          <div key={section} className="flex flex-col gap-3">
            <h2 className="text-base font-semibold text-[var(--color-text)]">
              {SECTION_LABELS[section] ?? section}
            </h2>

            {items.map((prop) => {
              const isEditing = editingId === prop.target_id;
              const isUnverified = prop.semantic_status === 'unverified' || !prop.rules_ran;
              const unconfirmedFlags = prop.flags.filter((f) => !f.confirmed);
              const displayedOriginal = stripInlineHtml(prop.original_text);
              const displayedProposal =
                prop.decision === 'edited' && prop.edited_text
                  ? prop.edited_text
                  : prop.proposed_text;
              const draftText = draftsById[prop.target_id] ?? displayedProposal;

              return (
                <article
                  key={prop.target_id}
                  data-testid={`proposal-${prop.target_id}`}
                  aria-label={`${SECTION_LABELS[section] ?? section} item ${prop.target_id}`}
                  className="flex flex-col gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                        {prop.entry_label || prop.target_id}
                      </span>
                      <Badge>{decisionLabel(prop.decision)}</Badge>
                      {prop.decision === 'rejected' ? null : isUnverified ? (
                        <Badge variant="warning">Unverified</Badge>
                      ) : unconfirmedFlags.length > 0 ? (
                        <Badge variant="danger">
                          {unconfirmedFlags.length} flag{unconfirmedFlags.length === 1 ? '' : 's'}
                        </Badge>
                      ) : (
                        <Badge variant="success">Verified</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {prop.source_ids.map((sid) => {
                        const chipKey = `${prop.target_id}:${sid}`;
                        const isOpen = hoveredChipKey === chipKey || pinnedChipKey === chipKey;
                        const isPinned = pinnedChipKey === chipKey;
                        return (
                          <div key={chipKey} className="relative">
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onMouseEnter={() => {
                                setHoveredChipKey(chipKey);
                              }}
                              onMouseLeave={() => {
                                setHoveredChipKey((cur) => (cur === chipKey ? null : cur));
                              }}
                              onFocus={() => {
                                setHoveredChipKey(chipKey);
                              }}
                              onBlur={() => {
                                setHoveredChipKey((cur) => (cur === chipKey ? null : cur));
                              }}
                              onClick={() => {
                                setPinnedChipKey(isPinned ? null : chipKey);
                              }}
                              className="rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2 py-0.5 text-xs text-[var(--color-text)]"
                            >
                              Original bullet
                            </button>
                            {isOpen ? (
                              <div
                                role="tooltip"
                                className="absolute right-0 z-20 mt-1 w-64 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-xs text-[var(--color-text)] shadow-md"
                              >
                                {displayedOriginal}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-md bg-[var(--color-surface-2)] p-3">
                      <p className="mb-1 text-xs font-medium text-[var(--color-text-secondary)]">
                        Original
                      </p>
                      <p className="break-words text-sm text-[var(--color-text)]">
                        {displayedOriginal}
                      </p>
                    </div>
                    <div className="rounded-md border border-[var(--color-border)] p-3">
                      <p className="mb-1 text-xs font-medium text-[var(--color-text-secondary)]">
                        Proposed
                      </p>
                      {isEditing ? (
                        <div className="flex flex-col gap-2">
                          <Textarea
                            aria-label={`Edit proposal ${prop.target_id}`}
                            value={draftText}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftsById((prev) => ({ ...prev, [prop.target_id]: val }));
                            }}
                            rows={3}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={busy || !isCompleted || !draftText.trim()}
                              onClick={() => void sendDecision('edit', prop.target_id, draftText)}
                            >
                              Save edit
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingId(null);
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="break-words text-sm text-[var(--color-text)]">
                            {displayedProposal}
                          </p>
                          {prop.rationale ? (
                            <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
                              Why: {prop.rationale}
                            </p>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>

                  {prop.flags.length > 0 && prop.decision !== 'rejected' ? (
                    <div className="flex flex-col gap-2 rounded-md border border-[var(--color-danger)] bg-[var(--color-danger-soft)] p-3">
                      {prop.flags.map((flag, idx) => (
                        <div key={`${flag.kind}-${flag.value}-${String(idx)}`} className="text-xs">
                          <span className="font-semibold text-[var(--color-danger)]">
                            Flag ({flag.kind}): {flag.value}
                          </span>
                          <span className="text-[var(--color-danger)]"> — {flag.reason}</span>
                          {flag.confirmed ? (
                            <span className="ml-2 font-medium text-[var(--color-text-secondary)]">
                              (Confirmed)
                            </span>
                          ) : null}
                        </div>
                      ))}
                      {unconfirmedFlags.length > 0 && !isUnverified ? (
                        <div>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy || !isCompleted}
                            onClick={() => void sendDecision('confirm_flags', prop.target_id)}
                          >
                            Confirm flag
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {isUnverified && prop.decision !== 'rejected' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-xs">
                      <span className="text-[var(--color-text)]">
                        Semantic check could not verify this proposal. Retry the check or reject it.
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy || !isCompleted}
                        onClick={() => void handleRetrySemantic(prop.target_id)}
                      >
                        Retry check
                      </Button>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant={prop.decision === 'accepted' ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={busy || !isCompleted}
                      onClick={() => void sendDecision('accept', prop.target_id)}
                    >
                      Accept
                    </Button>
                    <Button
                      type="button"
                      variant={prop.decision === 'rejected' ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={busy || !isCompleted}
                      onClick={() => void sendDecision('reject', prop.target_id)}
                    >
                      Reject
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy || !isCompleted}
                      onClick={() => {
                        setEditingId(prop.target_id);
                        setDraftsById((prev) => ({
                          ...prev,
                          [prop.target_id]: prev[prop.target_id] ?? displayedProposal,
                        }));
                      }}
                    >
                      Edit
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
