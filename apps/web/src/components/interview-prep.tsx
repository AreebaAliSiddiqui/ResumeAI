'use client';

import * as React from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { ArrowLeft, GraduationCap, Sparkles, Trash2 } from 'lucide-react';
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
  Progress,
} from '@resumeai/ui';

import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { FormMessage } from '@/components/form-message';
import { PrivacyShield } from '@/components/privacy-shield';
import { TruthBadge, TruthReasons } from '@/components/truth-verdict';
import {
  addInterviewQuestions,
  deleteQuestion,
  draftAnswer,
  getInterviewPrep,
  rateQuestion,
  type DraftAnswer,
  type InterviewPrep as Prep,
  type InterviewQuestion,
  type PracticeRating,
  type StarAnswer,
} from '@/lib/facts-api';
import { practiceOrder } from '@/lib/gap-coach';
import { ResumeApiError } from '@/lib/resumes-api';

const PARTS = [
  ['situation', 'Situation'],
  ['task', 'Task'],
  ['action', 'Action'],
  ['result', 'Result'],
] as const;

const RATINGS: Record<
  PracticeRating,
  { label: string; variant: 'danger' | 'warning' | 'success' }
> = {
  again: { label: 'Again', variant: 'danger' },
  almost: { label: 'Almost', variant: 'warning' },
  got_it: { label: 'Got it', variant: 'success' },
};

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ResumeApiError ? err.message : fallback;
}

function StarParts({ answer }: { answer: StarAnswer }): React.ReactElement {
  return (
    <dl className="space-y-2 text-sm">
      {PARTS.map(([key, label]) => (
        <div key={key}>
          <dt className="text-xs font-semibold text-[var(--color-text-secondary)]">{label}</dt>
          <dd className="[overflow-wrap:anywhere]">
            {answer[key] || (
              <span className="text-[var(--color-text-secondary)]">
                Not in your facts yet. Add one to fill this in.
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Flashcards({
  questions,
  onRated,
  onExit,
}: {
  questions: InterviewQuestion[];
  onRated: (question: InterviewQuestion) => void;
  onExit: () => void;
}): React.ReactElement {
  // Fixed for the round, so that rating a card does not move the others.
  const [cards] = React.useState(() => practiceOrder(questions));
  const [index, setIndex] = React.useState(0);
  const [shown, setShown] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [ratings, setRatings] = React.useState<PracticeRating[]>([]);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const card = cards[index];

  React.useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  async function handleRate(rating: PracticeRating): Promise<void> {
    if (!card || saving) return;
    setSaving(true);
    setError(null);
    try {
      onRated(await rateQuestion(card.id, rating));
      setRatings((prev) => [...prev, rating]);
      setShown(false);
      setIndex((prev) => prev + 1);
    } catch (err: unknown) {
      setError(messageOf(err, 'Could not save your rating. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="Flashcards"
      className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
    >
      <div className="space-y-1.5">
        <p className="text-xs text-[var(--color-text-secondary)]">
          {card ? `Card ${String(index + 1)} of ${String(cards.length)}` : 'Round finished'}
        </p>
        <Progress
          aria-label="Cards done"
          className="h-1.5 bg-[var(--color-border)]"
          value={(index / Math.max(cards.length, 1)) * 100}
        />
      </div>
      {card ? (
        <>
          <Badge
            variant="outline"
            className="max-w-full whitespace-normal [overflow-wrap:anywhere]"
          >
            {card.requirement}
          </Badge>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-xl font-semibold [overflow-wrap:anywhere] focus:outline-none"
          >
            {card.question}
          </h2>
          {shown ? (
            <>
              {card.answer ? (
                <StarParts answer={card.answer} />
              ) : (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  There is no draft for this one yet. Rate the answer you gave.
                </p>
              )}
              <div role="group" aria-label="How did it go?" className="flex flex-wrap gap-2">
                {(['again', 'almost', 'got_it'] as const).map((rating) => (
                  <Button
                    key={rating}
                    type="button"
                    variant="outline"
                    aria-disabled={saving}
                    onClick={() => {
                      void handleRate(rating);
                    }}
                  >
                    {RATINGS[rating].label}
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-[var(--color-text-secondary)]">
                Say your answer out loud, then compare.
              </p>
              <Button
                type="button"
                onClick={() => {
                  setShown(true);
                }}
              >
                Show answer
              </Button>
            </div>
          )}
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
        </>
      ) : (
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold focus:outline-none">
          You got {ratings.filter((rating) => rating === 'got_it').length} of {cards.length}
        </h2>
      )}
      <Button type="button" size="sm" variant="ghost" className="-ml-3" onClick={onExit}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to questions
      </Button>
    </section>
  );
}

function QuestionCard({
  question,
  canDraft,
  onChanged,
  onDeleted,
  onUsed,
}: {
  question: InterviewQuestion;
  canDraft: boolean;
  onChanged: (question: InterviewQuestion) => void;
  onDeleted: () => void;
  onUsed: () => void;
}): React.ReactElement {
  const [busy, setBusy] = React.useState<'draft' | 'delete' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState<DraftAnswer | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const deleteButtonRef = React.useRef<HTMLButtonElement>(null);
  const rating = question.rating ? RATINGS[question.rating] : null;

  async function handleDraft(): Promise<void> {
    if (busy) return;
    setBusy('draft');
    setError(null);
    setAttempt(null);
    try {
      const result = await draftAnswer(question.id);
      setAttempt(result);
      onChanged(result.question);
    } catch (err: unknown) {
      setError(messageOf(err, 'Could not draft an answer. Please try again.'));
    } finally {
      setBusy(null);
      onUsed();
    }
  }

  async function handleDelete(): Promise<void> {
    if (busy) return;
    setBusy('delete');
    setError(null);
    try {
      await deleteQuestion(question.id);
      onDeleted();
    } catch (err: unknown) {
      if (err instanceof ResumeApiError && err.status === 404) {
        onDeleted();
        return;
      }
      setConfirming(false);
      setError(messageOf(err, 'Could not delete this question. Please try again.'));
      setBusy(null);
    }
  }

  return (
    <li className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">
          {question.question}
        </h3>
        {rating ? (
          <Badge variant={rating.variant} className="shrink-0">
            {rating.label}
          </Badge>
        ) : null}
      </div>
      {question.answer ? <StarParts answer={question.answer} /> : null}
      {question.answer && question.answer_outdated ? (
        <p role="note" className="text-xs text-[var(--color-warning)]">
          A fact behind this answer has changed or was deleted. Draft it again to stay accurate.
        </p>
      ) : null}
      {question.answer && question.fact_ids.length > 0 ? (
        <p className="flex flex-wrap gap-x-3 text-xs">
          {question.fact_ids.map((id, i) => (
            <Link
              key={id}
              href={`/app/facts#fact-${id}`}
              className="text-[var(--color-primary)] underline"
            >
              Source fact {i + 1}
            </Link>
          ))}
        </p>
      ) : null}

      {attempt && (attempt.status === 'blocked' || attempt.status === 'unverified') ? (
        <div
          role="status"
          className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 p-3"
        >
          <TruthBadge status={attempt.status} />
          <p className="text-sm text-[var(--color-text-secondary)] line-through [overflow-wrap:anywhere]">
            {PARTS.map(([key]) => attempt.draft[key])
              .filter(Boolean)
              .join(' ')}
          </p>
          <TruthReasons status={attempt.status} flags={attempt.flags} />
          <p className="text-xs text-[var(--color-text-secondary)]">This draft was not saved.</p>
        </div>
      ) : null}
      {attempt?.status === 'empty' ? (
        <p role="status" className="text-sm text-[var(--color-text-secondary)]">
          None of your facts answer this question yet.{' '}
          <Link href="/app/facts" className="text-[var(--color-primary)] underline">
            Add a fact
          </Link>{' '}
          and try again.
        </p>
      ) : null}
      {attempt ? (
        <PrivacyShield
          redactions={attempt.privacy.redactions}
          loadReport={() => Promise.resolve(attempt.privacy)}
        />
      ) : null}
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canDraft}
          aria-disabled={busy !== null}
          aria-label={`${question.answer ? 'Draft again' : 'Draft answer'}: ${question.question}`}
          onClick={() => {
            void handleDraft();
          }}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {busy === 'draft'
            ? 'Drafting and checking…'
            : question.answer
              ? 'Draft again'
              : 'Draft answer'}
        </Button>
        <Button
          ref={deleteButtonRef}
          type="button"
          size="sm"
          variant="ghost"
          aria-disabled={busy !== null}
          aria-label={`Delete question: ${question.question}`}
          onClick={() => {
            if (!busy) setConfirming(true);
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
        <Dialog
          open={confirming}
          onOpenChange={(open) => {
            if (!open && !busy) setConfirming(false);
          }}
        >
          <DialogContent
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              deleteButtonRef.current?.focus();
            }}
          >
            <DialogHeader className="pr-8 [overflow-wrap:anywhere]">
              <DialogTitle>Delete this question?</DialogTitle>
              <DialogDescription>
                &ldquo;{question.question}&rdquo; will be deleted with its answer and practice
                progress. This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  if (!busy) setConfirming(false);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                aria-disabled={busy !== null}
                onClick={() => {
                  void handleDelete();
                }}
              >
                {busy === 'delete' ? 'Deleting…' : 'Delete question'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </li>
  );
}

export function InterviewPrep({ jobId }: { jobId: string }): React.ReactElement {
  const [prep, setPrep] = React.useState<Prep | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [writing, setWriting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [practising, setPractising] = React.useState(false);
  const { usage, refreshUsage } = useAiUsage();
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  const load = React.useCallback(async (): Promise<void> => {
    setLoadError(null);
    try {
      setPrep(await getInterviewPrep(jobId));
    } catch (err: unknown) {
      setLoadError(messageOf(err, 'Could not load interview prep.'));
    }
  }, [jobId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function handleWrite(): Promise<void> {
    if (writing) return;
    setWriting(true);
    setError(null);
    try {
      setPrep(await addInterviewQuestions(jobId));
    } catch (err: unknown) {
      setError(messageOf(err, 'Could not write questions. Please try again.'));
    } finally {
      setWriting(false);
      refreshUsage();
    }
  }

  const change = (next: InterviewQuestion): void => {
    setPrep(
      (prev) =>
        prev && { ...prev, questions: prev.questions.map((q) => (q.id === next.id ? next : q)) },
    );
  };

  const questions = prep?.questions ?? [];
  const known = questions.filter((q) => q.rating === 'got_it').length;
  const requirements = [...new Set(questions.map((q) => q.requirement))];
  const writeButton = (
    label: string,
    variant: 'primary' | 'outline' = 'primary',
  ): React.ReactElement => (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={usage?.remaining === 0}
      aria-disabled={writing}
      onClick={() => {
        void handleWrite();
      }}
    >
      <Sparkles className="h-4 w-4" aria-hidden="true" />
      {writing ? 'Writing questions…' : label}
    </Button>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/app/jobs"
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Jobs
        </Link>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight focus:outline-none"
        >
          Interview Prep
        </h1>
        {prep ? (
          <p className="mt-1 text-sm text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
            {prep.job_company ? `${prep.job_title} · ${prep.job_company}` : prep.job_title}
          </p>
        ) : null}
      </div>

      {loadError ? (
        <div className="space-y-3">
          <FormMessage tone="error">{loadError}</FormMessage>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void load();
            }}
          >
            Try again
          </Button>
        </div>
      ) : !prep ? (
        <p className="text-sm text-[var(--color-text-secondary)]">Loading interview prep…</p>
      ) : practising ? (
        <Flashcards
          questions={questions}
          onRated={change}
          onExit={() => {
            flushSync(() => {
              setPractising(false);
            });
            headingRef.current?.focus();
          }}
        />
      ) : questions.length === 0 ? (
        <>
          <EmptyState
            icon={<GraduationCap className="h-8 w-8" aria-hidden="true" />}
            title="No questions yet"
            description={
              prep.requirements_without_questions > 0
                ? 'Get likely questions for each requirement of this job, then draft answers from your facts.'
                : 'No requirements were found in this job description, so there is nothing to ask about.'
            }
            {...(prep.requirements_without_questions > 0
              ? { action: writeButton('Write questions') }
              : {})}
          />
          <AiUsageNote usage={usage} />
        </>
      ) : (
        <>
          <section
            aria-label="Progress"
            className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium" data-testid="practice-progress">
                {known} of {questions.length} questions known
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setPractising(true);
                  }}
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  Practise
                </Button>
                {prep.requirements_without_questions > 0
                  ? writeButton(
                      `Add questions for ${String(prep.requirements_without_questions)} more`,
                      'outline',
                    )
                  : null}
              </div>
            </div>
            <Progress
              aria-label="Questions known"
              value={(known / questions.length) * 100}
              variant="success"
              className="bg-[var(--color-border)]"
            />
            <AiUsageNote usage={usage} />
            <p className="text-xs text-[var(--color-text-secondary)]">
              Answers are drafted only from your{' '}
              <Link href="/app/facts" className="text-[var(--color-primary)] underline">
                fact bank
              </Link>
              . Each draft uses one AI run.
            </p>
          </section>
          {requirements.map((requirement) => (
            <section key={requirement} className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
                {requirement}
              </h2>
              <ul className="space-y-3">
                {questions
                  .filter((q) => q.requirement === requirement)
                  .map((q) => (
                    <QuestionCard
                      key={q.id}
                      question={q}
                      canDraft={usage?.remaining !== 0}
                      onChanged={change}
                      onUsed={refreshUsage}
                      onDeleted={() => {
                        // The open dialog holds the focus until it is gone.
                        flushSync(() => {
                          setPrep(
                            (prev) =>
                              prev && {
                                ...prev,
                                questions: prev.questions.filter((item) => item.id !== q.id),
                              },
                          );
                        });
                        headingRef.current?.focus();
                        // Also counts the requirements that have no question left.
                        void load();
                      }}
                    />
                  ))}
              </ul>
            </section>
          ))}
        </>
      )}
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
    </div>
  );
}
