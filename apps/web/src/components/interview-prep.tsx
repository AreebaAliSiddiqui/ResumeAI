'use client';

import * as React from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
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
  {
    part: 'situation',
    get label() {
      return translate('InterviewPrep.situation');
    },
  },
  {
    part: 'task',
    get label() {
      return translate('InterviewPrep.task');
    },
  },
  {
    part: 'action',
    get label() {
      return translate('InterviewPrep.action');
    },
  },
  {
    part: 'result',
    get label() {
      return translate('InterviewPrep.result');
    },
  },
] as const;

const RATINGS: Record<
  PracticeRating,
  { label: string; variant: 'danger' | 'warning' | 'success' }
> = {
  again: {
    get label() {
      return translate('InterviewPrep.again');
    },
    variant: 'danger',
  },
  almost: {
    get label() {
      return translate('InterviewPrep.almost');
    },
    variant: 'warning',
  },
  got_it: {
    get label() {
      return translate('InterviewPrep.gotIt');
    },
    variant: 'success',
  },
};

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ResumeApiError ? err.message : fallback;
}

function StarParts({ answer }: { answer: StarAnswer }): React.ReactElement {
  const t = useTranslations('InterviewPrep');
  return (
    <dl className="space-y-2 text-sm">
      {PARTS.map(({ part: key, label }) => (
        <div key={key}>
          <dt className="text-xs font-semibold text-[var(--color-text-secondary)]">{label}</dt>
          <dd className="[overflow-wrap:anywhere]">
            {answer[key] || (
              <span className="text-[var(--color-text-secondary)]">
                {t('notInYourFactsYetAdd')}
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
  const t = useTranslations('InterviewPrep');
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
      setError(messageOf(err, t('couldNotSaveYourRatingPlease')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label={t('flashcards')}
      className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
    >
      <div className="space-y-1.5">
        <p className="text-xs text-[var(--color-text-secondary)]">
          {card
            ? t('cardIndexOfCount', { index: index + 1, count: cards.length })
            : t('roundFinished')}
        </p>
        <Progress
          aria-label={t('cardsDone')}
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
                  {t('thereIsNoDraftForThis')}
                </p>
              )}
              <div role="group" aria-label={t('howDidItGo')} className="flex flex-wrap gap-2">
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
                {t('sayYourAnswerOutLoudThen')}
              </p>
              <Button
                type="button"
                onClick={() => {
                  setShown(true);
                }}
              >
                {t('showAnswer')}
              </Button>
            </div>
          )}
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
        </>
      ) : (
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold focus:outline-none">
          {t('youGotCountOfCount2', {
            count: ratings.filter((rating) => rating === 'got_it').length,
            count2: cards.length,
          })}
        </h2>
      )}
      <Button type="button" size="sm" variant="ghost" className="-ml-3" onClick={onExit}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('backToQuestions')}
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
  const t = useTranslations('InterviewPrep');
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
      setError(messageOf(err, t('couldNotDraftAnAnswerPlease')));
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
      setError(messageOf(err, t('couldNotDeleteThisQuestionPlease')));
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
          {t('aFactBehindThisAnswerHas')}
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
              {t('sourceFactI', { i: i + 1 })}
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
            {PARTS.map(({ part: key }) => attempt.draft[key])
              .filter(Boolean)
              .join(' ')}
          </p>
          <TruthReasons status={attempt.status} flags={attempt.flags} />
          <p className="text-xs text-[var(--color-text-secondary)]">{t('thisDraftWasNotSaved')}</p>
        </div>
      ) : null}
      {attempt?.status === 'empty' ? (
        <p role="status" className="text-sm text-[var(--color-text-secondary)]">
          {t.rich('noneOfYourFactsAnswerThis', {
            link: (chunks) => (
              <Link href="/app/facts" className="text-[var(--color-primary)] underline">
                {chunks}
              </Link>
            ),
          })}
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
          aria-label={`${question.answer ? t('draftAgain') : t('draftAnswer')}: ${question.question}`}
          onClick={() => {
            void handleDraft();
          }}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {busy === 'draft'
            ? t('draftingAndChecking')
            : question.answer
              ? t('draftAgain')
              : t('draftAnswer')}
        </Button>
        <Button
          ref={deleteButtonRef}
          type="button"
          size="sm"
          variant="ghost"
          aria-disabled={busy !== null}
          aria-label={t('deleteQuestionQuestion', { question: question.question })}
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
              <DialogTitle>{t('deleteThisQuestion')}</DialogTitle>
              <DialogDescription>
                {t('questionWillBeDeletedWithIts', { question: question.question })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  if (!busy) setConfirming(false);
                }}
              >
                {t('cancel')}
              </Button>
              <Button
                variant="destructive"
                aria-disabled={busy !== null}
                onClick={() => {
                  void handleDelete();
                }}
              >
                {busy === 'delete' ? t('deleting') : t('deleteQuestion')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </li>
  );
}

export function InterviewPrep({ jobId }: { jobId: string }): React.ReactElement {
  const t = useTranslations('InterviewPrep');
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
      setLoadError(messageOf(err, t('couldNotLoadInterviewPrep')));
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
      setError(messageOf(err, t('couldNotWriteQuestionsPleaseTry')));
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
      {writing ? t('writingQuestions') : label}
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
          {t('backToJobs')}
        </Link>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight focus:outline-none"
        >
          {t('interviewPrep')}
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
            {t('tryAgain')}
          </Button>
        </div>
      ) : !prep ? (
        <p className="text-sm text-[var(--color-text-secondary)]">{t('loadingInterviewPrep')}</p>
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
            title={t('noQuestionsYet')}
            description={
              prep.requirements_without_questions > 0
                ? t('getLikelyQuestionsForEachRequirement')
                : t('noRequirementsWereFoundInThis')
            }
            {...(prep.requirements_without_questions > 0
              ? { action: writeButton(t('writeQuestions')) }
              : {})}
          />
          <AiUsageNote usage={usage} />
        </>
      ) : (
        <>
          <section
            aria-label={t('progress')}
            className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium" data-testid="practice-progress">
                {t('knownOfCountQuestionsKnown', { known, count: questions.length })}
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
                  {t('practise')}
                </Button>
                {prep.requirements_without_questions > 0
                  ? writeButton(
                      t('addQuestionsForRequirementswithoutquestionsMore', {
                        requirementsWithoutQuestions: prep.requirements_without_questions,
                      }),
                      'outline',
                    )
                  : null}
              </div>
            </div>
            <Progress
              aria-label={t('questionsKnown')}
              value={(known / questions.length) * 100}
              variant="success"
              className="bg-[var(--color-border)]"
            />
            <AiUsageNote usage={usage} />
            <p className="text-xs text-[var(--color-text-secondary)]">
              {t.rich('answersAreDraftedOnlyFromYour', {
                link: (chunks) => (
                  <Link href="/app/facts" className="text-[var(--color-primary)] underline">
                    {chunks}
                  </Link>
                ),
              })}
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
