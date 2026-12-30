'use client';

import * as React from 'react';
import { ArrowLeft, Check, Sparkles } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@resumeai/ui';

import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { FormMessage } from '@/components/form-message';
import { PrivacyShield } from '@/components/privacy-shield';
import { TruthBadge, TruthReasons } from '@/components/truth-verdict';
import {
  createFact,
  deleteFact,
  FACT_MAX_LENGTH,
  listFacts,
  updateFact,
  writeFactBullets,
  type Fact,
  type FactBullets,
} from '@/lib/facts-api';
import {
  addFactBullet,
  COACH_QUESTIONS,
  factsFor,
  hasFactBullet,
  listBulletTargets,
  suggestTarget,
} from '@/lib/gap-coach';
import { ResumeApiError, type ResumeDocument } from '@/lib/resumes-api';

const REVIEW = COACH_QUESTIONS.length;
/** The API accepts this many facts at once. */
const MAX_SOURCES = 20;

interface GapCoachProps {
  requirement: { id: string; text: string };
  jobId: string;
  doc: ResumeDocument;
  onChangeDoc: (doc: ResumeDocument) => void;
  onRerun: () => void;
  onClose: () => void;
  /** The dialog has no trigger element, so its owner decides where the focus goes. */
  onReturnFocus: () => void;
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ResumeApiError ? err.message : fallback;
}

/** Asks about one missing requirement, card by card, and turns the answers into bullets. */
export function GapCoach({
  requirement,
  jobId,
  doc,
  onChangeDoc,
  onRerun,
  onClose,
  onReturnFocus,
}: GapCoachProps): React.ReactElement {
  const [facts, setFacts] = React.useState<Fact[] | null>(null);
  const [step, setStep] = React.useState(0);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState<'save' | 'write' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [closeFailed, setCloseFailed] = React.useState(false);
  const [result, setResult] = React.useState<FactBullets | null>(null);
  const [chosenTarget, setChosenTarget] = React.useState('');
  const { usage, refreshUsage } = useAiUsage();
  const answerRef = React.useRef<HTMLTextAreaElement>(null);
  const reviewRef = React.useRef<HTMLHeadingElement>(null);
  const resultRef = React.useRef<HTMLHeadingElement>(null);
  const targetRef = React.useRef<HTMLButtonElement>(null);
  const [targetMissing, setTargetMissing] = React.useState(false);
  const answerId = React.useId();
  const targetId = React.useId();

  const savedFor = (index: number, list = facts): Fact | undefined =>
    list?.find((fact) => fact.question === COACH_QUESTIONS[index]?.question);
  const saved = savedFor(step);
  const dirty = Boolean(text.trim()) && text.trim() !== (saved?.text ?? '');
  // An empty card with a saved answer. Only the button that says so deletes it.
  const cleared = saved !== undefined && !text.trim();
  const targets = listBulletTargets(doc);
  const target = targets.some((item) => item.value === chosenTarget)
    ? chosenTarget
    : suggestTarget(doc, facts ?? []);
  const added = result?.bullets.some((b) => hasFactBullet(doc, b.text, b.fact_ids)) ?? false;

  const latestLoad = React.useRef(0);
  const load = React.useCallback(async (): Promise<void> => {
    const request = ++latestLoad.current;
    setError(null);
    try {
      // Oldest first, which is the order of the questions.
      const found = factsFor(await listFacts(), requirement.text).reverse();
      // Only the latest reply counts: a second one would erase what is being typed.
      if (request !== latestLoad.current) return;
      setFacts(found);
      setText(found.find((fact) => fact.question === COACH_QUESTIONS[0].question)?.text ?? '');
    } catch (err: unknown) {
      if (request !== latestLoad.current) return;
      setError(messageOf(err, 'Could not load your fact bank.'));
    }
  }, [requirement.text]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const loaded = facts !== null;
  React.useEffect(() => {
    if (!loaded) return;
    if (step === REVIEW) reviewRef.current?.focus();
    else answerRef.current?.focus();
  }, [step, loaded]);

  // New bullets appear below the fold on small screens.
  React.useEffect(() => {
    if (!result) return;
    resultRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    resultRef.current?.focus({ preventScroll: true });
  }, [result]);

  /** Saves the card at once, so that leaving later loses nothing. Resolves to null on failure. */
  async function saveAnswer(): Promise<Fact[] | null> {
    const current = facts ?? [];
    if (!dirty) return current;
    setBusy('save');
    setError(null);
    const answer = text.trim();
    const create = (): Promise<Fact> =>
      createFact({
        text: answer,
        question: COACH_QUESTIONS[step]?.question ?? '',
        requirement: requirement.text,
        job_posting_id: jobId,
      });
    try {
      const fact = saved
        ? await updateFact(saved.id, answer).catch((err: unknown) => {
            // Deleted in the fact bank in the meantime.
            if (err instanceof ResumeApiError && err.status === 404) return create();
            throw err;
          })
        : await create();
      const next = saved
        ? current.map((item) => (item.id === saved.id ? fact : item))
        : [...current, fact];
      setFacts(next);
      // The bullets were written from the old answer.
      setResult(null);
      return next;
    } catch (err: unknown) {
      setError(messageOf(err, 'Could not save this answer. Please try again.'));
      return null;
    } finally {
      setBusy(null);
    }
  }

  /** Deletes the answer of a cleared card, so that no bullet uses it. Null on failure. */
  async function deleteAnswer(fact: Fact): Promise<Fact[] | null> {
    setBusy('save');
    setError(null);
    try {
      await deleteFact(fact.id);
    } catch (err: unknown) {
      // Already deleted in the fact bank.
      if (!(err instanceof ResumeApiError && err.status === 404)) {
        setError(messageOf(err, 'Could not delete this answer. Please try again.'));
        return null;
      }
    } finally {
      setBusy(null);
    }
    const next = (facts ?? []).filter((item) => item.id !== fact.id);
    setFacts(next);
    // The bullets may have been written from this answer.
    setResult(null);
    return next;
  }

  async function goTo(next: number, deleteCleared = false): Promise<void> {
    const current = deleteCleared && cleared ? await deleteAnswer(saved) : await saveAnswer();
    if (!current) return;
    setStep(next);
    setText(savedFor(next, current)?.text ?? '');
  }

  async function handleClose(): Promise<void> {
    if (busy) return;
    if (step < REVIEW && !(await saveAnswer())) {
      setCloseFailed(true);
      return;
    }
    onClose();
  }

  async function handleWrite(): Promise<void> {
    if (!facts || busy) return;
    setBusy('write');
    setError(null);
    try {
      const ids = facts.slice(-MAX_SOURCES).map((fact) => fact.id);
      setResult(await writeFactBullets(ids, jobId, requirement.id));
    } catch (err: unknown) {
      setError(messageOf(err, 'Could not write bullets. Please try again.'));
    } finally {
      setBusy(null);
      refreshUsage();
    }
  }

  const card = COACH_QUESTIONS[step];
  const privacy = result?.privacy;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) void handleClose();
      }}
    >
      <DialogContent
        className="flex max-h-[90vh] max-w-xl flex-col gap-4 overflow-hidden"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus();
        }}
      >
        <DialogHeader className="shrink-0 pr-8 [overflow-wrap:anywhere]">
          <DialogTitle>Gap Coach</DialogTitle>
          <DialogDescription>
            The job asks for: <strong>{requirement.text}</strong>
          </DialogDescription>
        </DialogHeader>

        {/* The padding keeps focus rings from being cut off. */}
        <div className="-m-1 min-h-0 space-y-4 overflow-y-auto p-1">
          {!loaded ? (
            error ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="self-start"
                onClick={() => {
                  void load();
                }}
              >
                Try again
              </Button>
            ) : (
              <p className="text-sm text-[var(--color-text-secondary)]">Loading your facts…</p>
            )
          ) : card ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy) void goTo(step + 1, true);
              }}
            >
              <div className="space-y-1.5">
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Question {step + 1} of {COACH_QUESTIONS.length}
                </p>
                <Progress
                  aria-label="Questions"
                  className="h-1.5 bg-[var(--color-border)]"
                  value={((step + 1) / COACH_QUESTIONS.length) * 100}
                />
              </div>
              <div className="space-y-2.5">
                <label htmlFor={answerId} className="block text-base font-semibold">
                  {card.question}
                </label>
                <p id={`${answerId}-hint`} className="text-sm text-[var(--color-text-secondary)]">
                  {card.hint}
                </p>
                <Textarea
                  id={answerId}
                  ref={answerRef}
                  aria-describedby={`${answerId}-hint`}
                  rows={5}
                  maxLength={FACT_MAX_LENGTH}
                  readOnly={busy !== null}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setCloseFailed(false);
                  }}
                />
                <p role="status" className="text-xs text-[var(--color-text-secondary)]">
                  {cleared
                    ? 'Your saved answer is still in your fact bank. Continue to delete it, or go back or close to keep it.'
                    : 'Answers are saved to your fact bank as you go. Skip what does not apply.'}
                </p>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                {step > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (!busy) void goTo(step - 1);
                    }}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Back
                  </Button>
                ) : (
                  <span />
                )}
                <Button
                  type="submit"
                  size="sm"
                  variant={text.trim() ? 'primary' : 'outline'}
                  aria-disabled={busy !== null}
                >
                  {busy === 'save'
                    ? cleared
                      ? 'Deleting…'
                      : 'Saving…'
                    : text.trim()
                      ? 'Save and continue'
                      : cleared
                        ? 'Delete answer and continue'
                        : 'Skip'}
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <h3
                ref={reviewRef}
                tabIndex={-1}
                className="text-base font-semibold focus:outline-none"
              >
                {facts.length > 0 ? 'Your facts' : 'No facts yet'}
              </h3>
              {facts.length > 0 ? (
                <ul aria-label="Your facts" className="space-y-2">
                  {facts.map((fact) => (
                    <li
                      key={fact.id}
                      className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-sm [overflow-wrap:anywhere]"
                    >
                      {fact.question ? (
                        <p className="text-xs text-[var(--color-text-secondary)]">
                          {fact.question}
                        </p>
                      ) : null}
                      {fact.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  That is fine. If you have not done this, leave it off your resume. Answer at least
                  one question to get a bullet.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!busy) void goTo(0);
                  }}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Change answers
                </Button>
                {facts.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={usage?.remaining === 0}
                    aria-disabled={busy !== null}
                    onClick={() => {
                      void handleWrite();
                    }}
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    {busy === 'write'
                      ? 'Writing and checking…'
                      : result
                        ? 'Write again'
                        : 'Write bullets'}
                  </Button>
                ) : null}
              </div>
              {facts.length > 0 ? <AiUsageNote usage={usage} /> : null}

              {result?.bullets.length === 0 ? (
                <p role="status" className="text-sm text-[var(--color-text-secondary)]">
                  Your facts do not describe experience with this yet, so there is no bullet to
                  write.
                </p>
              ) : null}
              {result && result.bullets.length > 0 ? (
                <>
                  <h3
                    ref={resultRef}
                    tabIndex={-1}
                    className="border-t border-[var(--color-border)] pt-4 text-base font-semibold focus:outline-none"
                  >
                    Suggested bullets
                  </h3>
                  {targets.length > 0 ? (
                    <div>
                      <label htmlFor={targetId} className="mb-1 block text-xs font-medium">
                        Add to
                      </label>
                      <Select
                        value={target}
                        onValueChange={(value) => {
                          setChosenTarget(value);
                          setTargetMissing(false);
                        }}
                      >
                        <SelectTrigger
                          id={targetId}
                          ref={targetRef}
                          aria-invalid={targetMissing}
                          aria-describedby={target ? undefined : `${targetId}-hint`}
                        >
                          <SelectValue placeholder="Choose where you did this…" />
                        </SelectTrigger>
                        <SelectContent>
                          {targets.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {target ? null : (
                        <p
                          id={`${targetId}-hint`}
                          role={targetMissing ? 'alert' : undefined}
                          className={`mt-1 text-xs ${targetMissing ? 'text-[var(--color-danger)]' : 'text-[var(--color-text-secondary)]'}`}
                        >
                          Choose the role or project this belongs to, then add the bullet.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm">
                      Add a role, project or volunteering entry to your resume first. Your facts are
                      saved.
                    </p>
                  )}
                  <ul aria-label="Suggested bullets" className="space-y-3">
                    {result.bullets.map((bullet) => {
                      const passed = bullet.status === 'passed';
                      const inResume = hasFactBullet(doc, bullet.text, bullet.fact_ids);
                      return (
                        <li
                          key={bullet.text}
                          className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <TruthBadge status={bullet.status} />
                            <span className="text-xs text-[var(--color-text-secondary)]">
                              Strength {bullet.strength.score}
                            </span>
                          </div>
                          <p
                            className={`text-sm [overflow-wrap:anywhere] ${passed ? '' : 'text-[var(--color-text-secondary)] line-through'}`}
                          >
                            {bullet.text}
                          </p>
                          <TruthReasons status={bullet.status} flags={bullet.flags} />
                          {passed && targets.length > 0 ? (
                            <Button
                              type="button"
                              size="sm"
                              // Not `disabled`: that would drop the keyboard focus.
                              aria-disabled={inResume}
                              variant={inResume ? 'outline' : 'primary'}
                              onClick={() => {
                                if (inResume) return;
                                if (!target) {
                                  setTargetMissing(true);
                                  targetRef.current?.focus();
                                  return;
                                }
                                onChangeDoc(
                                  addFactBullet(doc, target, bullet.text, bullet.fact_ids),
                                );
                              }}
                            >
                              <Check className="h-4 w-4" aria-hidden="true" />
                              {inResume ? 'Added' : 'Add to resume'}
                            </Button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  {privacy ? (
                    <PrivacyShield
                      redactions={privacy.redactions}
                      loadReport={() => Promise.resolve(privacy)}
                    />
                  ) : null}
                </>
              ) : null}
            </div>
          )}

          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          {closeFailed ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="self-end"
              onClick={onClose}
            >
              Close without saving this answer
            </Button>
          ) : null}
        </div>
        {added && step === REVIEW ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] pt-4">
            <p role="status" className="text-sm font-medium text-[var(--color-success)]">
              Added to your resume.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onClose();
                onRerun();
              }}
            >
              Re-run Match Radar
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
