'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Textarea } from '@resumeai/ui';

import {
  applyTailorDecision,
  getTailorRun,
  retrySemanticCheck,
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
  const [draftText, setDraftText] = useState('');
  const [hoveredChipKey, setHoveredChipKey] = useState<string | null>(null);
  const [pinnedChipKey, setPinnedChipKey] = useState<string | null>(null);
  const [savedResumeId, setSavedResumeId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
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
    void load();
  }, [load]);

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
        if (action === 'edit') {
          setEditingId(null);
          setDraftText('');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Action failed. Please try again.');
      } finally {
        setBusy(false);
      }
    },
    [run],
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
      } finally {
        setBusy(false);
      }
    },
    [run],
  );

  const handleSave = useCallback(async () => {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      const res = await saveTailorRun(run.id, { revision: run.revision });
      setSavedResumeId(res.saved_resume_id);
      setRun((prev) => (prev ? { ...prev, saved_resume_id: res.saved_resume_id } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resolve remaining items before saving.');
    } finally {
      setBusy(false);
    }
  }, [run]);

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
        <p className="text-sm text-[var(--color-text-muted)]">Loading tailor run…</p>
      </section>
    );
  }

  if (!run) {
    return (
      <section aria-label="Tailor run review" className="mx-auto max-w-6xl p-4 sm:p-6">
        <p role="alert" className="text-sm text-[var(--color-danger-text)]">
          {error ?? 'Tailor run not found.'}
        </p>
      </section>
    );
  }

  const canSave =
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
          <h1 className="text-xl font-semibold text-[var(--color-text)]">Tailor diff review</h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            {run.counts.accepted} accepted · {run.counts.edited} edited · {run.counts.rejected}{' '}
            rejected · {run.counts.pending} pending
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy || run.counts.pending === 0}
            onClick={() => void sendDecision('accept_all')}
          >
            Accept all
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy || run.proposals.length === 0}
            onClick={() => void sendDecision('reject_all')}
          >
            Reject all
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !run.can_undo}
            onClick={() => void sendDecision('undo')}
          >
            Undo
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[var(--color-text-muted)]" data-testid="save-counts">
              Pending: {run.counts.pending} · Unverified: {run.counts.unverified}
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
        <p className="text-sm text-[var(--color-text-muted)]">
          Tailoring proposals are being generated ({run.status})…
        </p>
      ) : null}

      {run.status === 'failed' ? (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {run.error_message ?? 'Tailor run failed.'}
        </p>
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
              const displayedProposal =
                prop.decision === 'edited' && prop.edited_text
                  ? prop.edited_text
                  : prop.proposed_text;

              return (
                <article
                  key={prop.target_id}
                  data-testid={`proposal-${prop.target_id}`}
                  aria-label={`${SECTION_LABELS[section] ?? section} item ${prop.target_id}`}
                  className="flex flex-col gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-[var(--color-text-muted)]">
                        {prop.entry_label || prop.target_id}
                      </span>
                      <Badge>{decisionLabel(prop.decision)}</Badge>
                      {isUnverified ? (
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
                              Source: {sid}
                            </button>
                            {isOpen ? (
                              <div
                                role="tooltip"
                                className="absolute right-0 z-20 mt-1 w-64 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-xs text-[var(--color-text)] shadow-md"
                              >
                                {prop.original_text}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-md bg-[var(--color-surface-2)] p-3">
                      <p className="mb-1 text-xs font-medium text-[var(--color-text-muted)]">
                        Original
                      </p>
                      <p className="break-words text-sm text-[var(--color-text)]">
                        {prop.original_text}
                      </p>
                    </div>
                    <div className="rounded-md border border-[var(--color-border)] p-3">
                      <p className="mb-1 text-xs font-medium text-[var(--color-text-muted)]">
                        Proposed
                      </p>
                      {isEditing ? (
                        <div className="flex flex-col gap-2">
                          <Textarea
                            aria-label={`Edit proposal ${prop.target_id}`}
                            value={draftText}
                            onChange={(e) => {
                              setDraftText(e.target.value);
                            }}
                            rows={3}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={busy || !draftText.trim()}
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
                                setDraftText('');
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="break-words text-sm text-[var(--color-text)]">
                          {displayedProposal}
                        </p>
                      )}
                    </div>
                  </div>

                  {prop.flags.length > 0 ? (
                    <div className="flex flex-col gap-2 rounded-md border border-[var(--color-danger)] bg-[var(--color-danger-soft)] p-3">
                      {prop.flags.map((flag, idx) => (
                        <div key={`${flag.kind}-${flag.value}-${String(idx)}`} className="text-xs">
                          <span className="font-semibold text-[var(--color-danger)]">
                            Flag ({flag.kind}): {flag.value}
                          </span>
                          <span className="text-[var(--color-danger)]"> — {flag.reason}</span>
                          {flag.confirmed ? (
                            <span className="ml-2 font-medium text-[var(--color-text-muted)]">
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
                            disabled={busy}
                            onClick={() => void sendDecision('confirm_flags', prop.target_id)}
                          >
                            Confirm flag
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {isUnverified ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-xs">
                      <span className="text-[var(--color-text)]">
                        Semantic check could not verify this proposal. Retry the check or reject it.
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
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
                      disabled={busy}
                      onClick={() => void sendDecision('accept', prop.target_id)}
                    >
                      Accept
                    </Button>
                    <Button
                      type="button"
                      variant={prop.decision === 'rejected' ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={busy}
                      onClick={() => void sendDecision('reject', prop.target_id)}
                    >
                      Reject
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(prop.target_id);
                        setDraftText(displayedProposal);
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
