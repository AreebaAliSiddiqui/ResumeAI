'use client';

import * as React from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Check, Copy, Download, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@resumeai/ui';

import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { FormMessage } from '@/components/form-message';
import { PrivacyShield } from '@/components/privacy-shield';
import { ResumePageFrame } from '@/components/resume-page-frame';
import { RichTextInline } from '@/components/rich-text-inline';
import { TruthBadge, TruthReasons } from '@/components/truth-verdict';
import type { PrivacyReport } from '@/lib/ai';
import { startDownload } from '@/lib/download';
import {
  checkLetter,
  deleteLetter,
  exportLetter,
  getJobLetters,
  previewLetter,
  saveLetter,
  writeLetter,
  type JobLetters as Letters,
  type Letter,
  type LetterKind,
  type LetterLength,
  type LetterTone,
} from '@/lib/letters-api';
import { useLanguageOptions, type OutputLanguage } from '@/lib/languages';
import { ResumeApiError, type ResumePreview } from '@/lib/resumes-api';

const KINDS: { value: LetterKind; tab: string; noun: string; about: string }[] = [
  {
    value: 'cover_letter',
    get tab() {
      return translate('JobLetters.coverLetter');
    },
    get noun() {
      return translate('JobLetters.coverLetter2');
    },
    get about() {
      return translate('JobLetters.usesTheTemplateAndStyleOf');
    },
  },
  {
    value: 'linkedin',
    tab: 'LinkedIn',
    get noun() {
      return translate('JobLetters.linkedinNote');
    },
    get about() {
      return translate('JobLetters.aNoteForAConnectionRequest');
    },
  },
  {
    value: 'email',
    get tab() {
      return translate('JobLetters.email');
    },
    noun: 'email',
    get about() {
      return translate('JobLetters.aShortEmailToTheRecruiter');
    },
  },
];
const TONES: { value: LetterTone; label: string }[] = [
  {
    value: 'professional',
    get label() {
      return translate('JobLetters.professional');
    },
  },
  {
    value: 'friendly',
    get label() {
      return translate('JobLetters.friendly');
    },
  },
  {
    value: 'confident',
    get label() {
      return translate('JobLetters.confident');
    },
  },
];
const LENGTHS: { value: LetterLength; label: string }[] = [
  {
    value: 'short',
    get label() {
      return translate('JobLetters.shortAbout120Words');
    },
  },
  {
    value: 'medium',
    get label() {
      return translate('JobLetters.mediumAbout220Words');
    },
  },
  {
    value: 'long',
    get label() {
      return translate('JobLetters.longAbout330Words');
    },
  },
];

type Busy = 'write' | 'check' | 'delete' | 'pdf' | 'docx';

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ResumeApiError ? err.message : fallback;
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}): React.ReactElement {
  const id = React.useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-medium">
        {label}
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Counts like LinkedIn and the server, where an emoji is two characters. */
function CharacterCount({
  id,
  text,
  limit,
}: {
  id: string;
  text: string;
  limit: number;
}): React.ReactElement {
  const t = useTranslations('JobLetters');
  const over = text.length - limit;
  return (
    <p
      id={id}
      className={`text-xs ${over > 0 ? 'font-medium text-[var(--color-danger)]' : 'text-[var(--color-text-secondary)]'}`}
    >
      {over > 0
        ? t('characterCountOver', { count: text.length, limit, over })
        : t('characterCount', { count: text.length, limit })}
    </p>
  );
}

function LetterPreview({ letter }: { letter: Letter }): React.ReactElement {
  const t = useTranslations('JobLetters');
  const [preview, setPreview] = React.useState<ResumePreview | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [pages, setPages] = React.useState(1);

  React.useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    previewLetter(letter.id, controller.signal).then(setPreview, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
    };
  }, [letter.id, letter.body, letter.resume_id]);

  const [html] = Object.values(preview?.pages ?? {});
  return (
    <section aria-label={t('preview')} className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">{t('previewOfTheSavedLetter')}</h2>
        {preview ? (
          <Badge variant="outline">
            {pages === 1 ? t('n1Page') : t('aboutPagesPages', { pages })}
          </Badge>
        ) : null}
      </div>
      {failed ? (
        <FormMessage tone="error">{t('thePreviewCouldNotBeLoaded')}</FormMessage>
      ) : preview && html ? (
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] shadow-[var(--shadow-md)]">
          <ResumePageFrame
            title={t('coverLetterPreview')}
            html={html}
            geometry={preview}
            onPageCount={setPages}
          />
        </div>
      ) : (
        <p className="text-sm text-[var(--color-text-secondary)]">{t('loadingPreview')}</p>
      )}
    </section>
  );
}

function LetterPanel({
  kind,
  jobId,
  data,
  letter,
  canUseAi,
  onChanged,
  onUsed,
  onDirty,
}: {
  kind: (typeof KINDS)[number];
  jobId: string;
  data: Letters;
  letter: Letter | null;
  canUseAi: boolean;
  onChanged: (letter: Letter | null) => void;
  onUsed: () => void;
  onDirty: (dirty: boolean) => void;
}): React.ReactElement {
  const t = useTranslations('JobLetters');
  const firstResume = data.resumes[0]?.id ?? '';
  const [resumeId, setResumeId] = React.useState(letter?.resume_id ?? firstResume);
  const [tone, setTone] = React.useState<LetterTone>(letter?.tone ?? 'professional');
  const [length, setLength] = React.useState<LetterLength>(letter?.length ?? 'medium');
  const [language, setLanguage] = React.useState<OutputLanguage>(letter?.language ?? 'en');
  const languages = useLanguageOptions();
  const [subject, setSubject] = React.useState(letter?.subject ?? '');
  const [body, setBody] = React.useState(letter?.body ?? '');
  const [busy, setBusy] = React.useState<Busy | null>(null);
  const [confirming, setConfirming] = React.useState<'write' | 'delete' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<'subject' | 'body' | null>(null);
  const [privacy, setPrivacy] = React.useState<PrivacyReport | null>(null);
  const writeRef = React.useRef<HTMLButtonElement>(null);
  const openerRef = React.useRef<HTMLButtonElement>(null);
  const resultRef = React.useRef<HTMLHeadingElement>(null);
  const exportAbort = React.useRef<AbortController | null>(null);
  // What is on screen now, for when a slow request finishes.
  const latest = React.useRef({ subject, body });
  latest.current = { subject, body };
  const ids = React.useId();

  const isCover = kind.value === 'cover_letter';
  const limit = letter?.character_limit ?? null;
  const dirty =
    letter !== null && (body.trim() !== letter.body || subject.trim() !== letter.subject);
  const tooLong =
    (limit !== null && body.trim().length > limit) || subject.trim().length > data.subject_limit;
  const passed = letter?.status === 'passed' && !dirty;

  React.useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);

  React.useEffect(
    () => () => {
      exportAbort.current?.abort();
    },
    [],
  );

  function begin(action: Busy): void {
    setBusy(action);
    setError(null);
    setNotice(null);
    setCopied(null);
  }

  function edit(change: () => void): void {
    change();
    setNotice(null);
    setCopied(null);
  }

  async function handleWrite(): Promise<void> {
    if (busy) return;
    begin('write');
    try {
      const result = await writeLetter(jobId, {
        kind: kind.value,
        resume_id: resumeId,
        tone,
        length,
        language,
      });
      // The first letter adds the heading, which has to be there to take the focus.
      flushSync(() => {
        setSubject(result.letter.subject);
        setBody(result.letter.body);
        setPrivacy(result.privacy);
        onChanged(result.letter);
      });
      resultRef.current?.focus();
    } catch (err: unknown) {
      setError(messageOf(err, t('couldNotWriteThisPleaseTry')));
    } finally {
      setBusy(null);
      onUsed();
    }
  }

  async function handleCheck(): Promise<void> {
    if (busy || !letter) return;
    begin('check');
    try {
      if (dirty) {
        const sent = { subject, body };
        const saved = await saveLetter(letter.id, sent);
        onChanged(saved);
        // Anything typed in the meantime stays, and counts as a new edit.
        if (latest.current.body === sent.body) setBody(saved.body);
        if (latest.current.subject === sent.subject) setSubject(saved.subject);
      }
      onChanged(await checkLetter(letter.id));
    } catch (err: unknown) {
      setError(messageOf(err, t('couldNotCheckThisPleaseTry')));
    } finally {
      setBusy(null);
      onUsed();
    }
  }

  async function handleDelete(): Promise<void> {
    if (busy || !letter) return;
    begin('delete');
    try {
      await deleteLetter(letter.id);
    } catch (err: unknown) {
      if (!(err instanceof ResumeApiError && err.status === 404)) {
        setError(messageOf(err, t('couldNotDeleteThisPleaseTry')));
        setBusy(null);
        setConfirming(null);
        return;
      }
    }
    setBusy(null);
    setConfirming(null);
    setSubject('');
    setBody('');
    setPrivacy(null);
    onChanged(null);
  }

  async function handleExport(format: 'pdf' | 'docx'): Promise<void> {
    if (busy || !letter) return;
    const controller = new AbortController();
    exportAbort.current = controller;
    begin(format);
    try {
      const file = await exportLetter(letter.id, format, controller.signal);
      if (!file.download_url) throw new ResumeApiError(t('theFileIsUnavailable'), 503);
      startDownload(file.download_url, file.filename);
      setNotice(t('filenameIsReady', { filename: file.filename }));
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setError(messageOf(err, t('couldNotExportThisLetterPlease')));
    } finally {
      if (!controller.signal.aborted) setBusy(null);
    }
  }

  async function handleCopy(part: 'subject' | 'body'): Promise<void> {
    if (!letter) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(letter[part]);
      setCopied(part);
    } catch {
      setError(t('yourBrowserDidNotAllowCopying'));
    }
  }

  const copyButton = (part: 'subject' | 'body', label: string): React.ReactElement => (
    <Button
      type="button"
      size="sm"
      variant={part === 'body' ? 'primary' : 'outline'}
      disabled={!passed}
      onClick={() => {
        void handleCopy(part);
      }}
    >
      {copied === part ? (
        <Check className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Copy className="h-4 w-4" aria-hidden="true" />
      )}
      {copied === part ? t('copied') : label}
    </Button>
  );

  return (
    <div className="space-y-6">
      <section
        aria-label={t('options')}
        className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <p className="text-sm text-[var(--color-text-secondary)]">{kind.about}</p>
        <div className={`grid gap-4 ${isCover ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          <Choice
            label={t('basedOnResume')}
            value={resumeId}
            options={data.resumes.map((resume) => ({
              value: resume.id,
              label: resume.tailored
                ? t('titleTailoredForThisJob', { title: resume.title })
                : resume.title,
            }))}
            onChange={setResumeId}
          />
          <Choice
            label={t('tone')}
            value={tone}
            options={TONES}
            onChange={(value) => {
              setTone(value as LetterTone);
            }}
          />
          {isCover ? (
            <Choice
              label={t('length')}
              value={length}
              options={LENGTHS}
              onChange={(value) => {
                setLength(value as LetterLength);
              }}
            />
          ) : null}
          <Choice
            label={t('language')}
            value={language}
            options={languages}
            onChange={(value) => {
              setLanguage(value as OutputLanguage);
            }}
          />
        </div>
        <Button
          ref={writeRef}
          type="button"
          size="sm"
          variant={letter ? 'outline' : 'primary'}
          disabled={!canUseAi || !resumeId}
          aria-disabled={busy !== null}
          onClick={(event) => {
            if (busy) return;
            openerRef.current = event.currentTarget;
            if (letter) setConfirming('write');
            else void handleWrite();
          }}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {busy === 'write'
            ? t('writingAndChecking')
            : letter
              ? t('writeAgain')
              : t('writeNoun', { noun: kind.noun })}
        </Button>
      </section>

      {letter ? (
        <section
          aria-label={t('yourNoun', { noun: kind.noun })}
          className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              ref={resultRef}
              tabIndex={-1}
              className="text-base font-semibold focus:outline-none"
            >
              {t('yourNoun', { noun: kind.noun })}
            </h2>
            <div role="status">
              {dirty ? (
                <Badge variant="warning">{t('editedNotChecked')}</Badge>
              ) : (
                <TruthBadge status={letter.status} />
              )}
            </div>
          </div>
          {letter.resume_id === null ? (
            <FormMessage tone="error">{t('theResumeBehindThisWasDeleted')}</FormMessage>
          ) : !dirty && letter.status === 'blocked' ? (
            <div className="space-y-1.5">
              <p className="text-sm">
                {t.rich('yourResumeDoesNotSupportThese', {
                  link: (chunks) => (
                    <Link
                      href={`/app/resumes/${letter.resume_id ?? ''}`}
                      className="text-[var(--color-primary)] underline"
                    >
                      {chunks}
                    </Link>
                  ),
                })}
              </p>
              <TruthReasons status="blocked" flags={letter.flags} />
            </div>
          ) : !passed ? (
            <p className="text-xs text-[var(--color-text-secondary)]">
              {t('iscoverOnceTruthGuardHasChecked', { isCover: String(isCover) })}
            </p>
          ) : null}

          {kind.value === 'email' ? (
            <div className="space-y-1">
              <label htmlFor={`${ids}-subject`} className="block text-xs font-medium">
                {t('subject')}
              </label>
              <Input
                id={`${ids}-subject`}
                value={subject}
                aria-invalid={subject.trim().length > data.subject_limit}
                aria-describedby={`${ids}-subject-count`}
                onChange={(e) => {
                  edit(() => {
                    setSubject(e.target.value);
                  });
                }}
              />
              <CharacterCount
                id={`${ids}-subject-count`}
                text={subject.trim()}
                limit={data.subject_limit}
              />
            </div>
          ) : null}
          {isCover ? (
            <RichTextInline
              multiline
              className="[&_.ProseMirror_p+p]:mt-3"
              ariaLabel={t('coverLetter')}
              value={body}
              onChange={(next) => {
                edit(() => {
                  setBody(next);
                });
              }}
            />
          ) : (
            <div className="space-y-1">
              <label htmlFor={`${ids}-body`} className="block text-xs font-medium">
                {t('message')}
              </label>
              <Textarea
                id={`${ids}-body`}
                rows={kind.value === 'email' ? 12 : 5}
                value={body}
                aria-invalid={limit !== null && body.trim().length > limit}
                aria-describedby={`${ids}-count`}
                onChange={(e) => {
                  edit(() => {
                    setBody(e.target.value);
                  });
                }}
              />
              {limit !== null ? (
                <CharacterCount id={`${ids}-count`} text={body.trim()} limit={limit} />
              ) : null}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {isCover ? (
              (['pdf', 'docx'] as const).map((format) => (
                <Button
                  key={format}
                  type="button"
                  size="sm"
                  variant={passed && format === 'pdf' ? 'primary' : 'outline'}
                  disabled={!passed}
                  aria-disabled={busy !== null}
                  onClick={() => {
                    void handleExport(format);
                  }}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {busy === format ? t('preparing') : format.toUpperCase()}
                </Button>
              ))
            ) : (
              <>
                {copyButton('body', t('copyMessage'))}
                {kind.value === 'email' ? copyButton('subject', t('copySubject')) : null}
              </>
            )}
            {passed || letter.resume_id === null ? null : (
              <Button
                type="button"
                size="sm"
                disabled={!body.trim() || tooLong}
                aria-disabled={busy !== null}
                onClick={() => {
                  void handleCheck();
                }}
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {busy === 'check' ? t('checking') : dirty ? t('saveAndCheck') : t('checkAgain')}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-auto"
              aria-label={t('deleteNoun', { noun: kind.noun })}
              aria-disabled={busy !== null}
              onClick={(event) => {
                if (busy) return;
                openerRef.current = event.currentTarget;
                setConfirming('delete');
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
          {privacy ? (
            <PrivacyShield
              redactions={privacy.redactions}
              loadReport={() => Promise.resolve(privacy)}
            />
          ) : null}
        </section>
      ) : null}
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {notice ? <FormMessage tone="success">{notice}</FormMessage> : null}
      {isCover && letter?.resume_id ? <LetterPreview letter={letter} /> : null}

      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirming(null);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // The delete button is gone after deleting.
            const opener = openerRef.current;
            (opener?.isConnected ? opener : writeRef.current)?.focus();
          }}
        >
          <DialogHeader className="pr-8">
            <DialogTitle>
              {confirming === 'delete'
                ? t('deleteThisNoun', { noun: kind.noun })
                : t('replaceThisNoun', { noun: kind.noun })}
            </DialogTitle>
            <DialogDescription>
              {confirming === 'delete' ? t('thisCannotBeUndone') : t('aNewOneIsWrittenAnd')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                if (!busy) setConfirming(null);
              }}
            >
              {t('cancel')}
            </Button>
            <Button
              variant={confirming === 'delete' ? 'destructive' : 'primary'}
              aria-disabled={busy !== null}
              onClick={() => {
                if (confirming === 'delete') {
                  void handleDelete();
                } else {
                  setConfirming(null);
                  void handleWrite();
                }
              }}
            >
              {confirming === 'delete'
                ? busy === 'delete'
                  ? t('deleting')
                  : t('delete')
                : t('writeAgain')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function JobLetters({ jobId }: { jobId: string }): React.ReactElement {
  const t = useTranslations('JobLetters');
  const [data, setData] = React.useState<Letters | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [dirtyKinds, setDirtyKinds] = React.useState<LetterKind[]>([]);
  const { usage, refreshUsage } = useAiUsage();

  const load = React.useCallback(async (): Promise<void> => {
    setLoadError(null);
    try {
      const loaded = await getJobLetters(jobId);
      // A second load, such as in development, must not replace text that is being edited.
      setData((prev) => prev ?? loaded);
    } catch (err: unknown) {
      setLoadError(messageOf(err, t('couldNotLoadYourLetters')));
    }
  }, [jobId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const hasEdits = dirtyKinds.length > 0;
  React.useEffect(() => {
    if (!hasEdits) return;
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [hasEdits]);

  const markDirty = React.useMemo(
    () =>
      Object.fromEntries(
        KINDS.map(({ value }) => [
          value,
          (dirty: boolean) => {
            setDirtyKinds((prev) =>
              prev.includes(value) === dirty
                ? prev
                : dirty
                  ? [...prev, value]
                  : prev.filter((item) => item !== value),
            );
          },
        ]),
      ) as Record<LetterKind, (dirty: boolean) => void>,
    [],
  );

  function change(kind: LetterKind, next: Letter | null): void {
    setData(
      (prev) =>
        prev && {
          ...prev,
          letters: [...prev.letters.filter((item) => item.kind !== kind), ...(next ? [next] : [])],
        },
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/app/jobs"
          onClick={(event) => {
            if (hasEdits && !window.confirm(t('leaveWithoutSavingYourEdits'))) {
              event.preventDefault();
            }
          }}
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t('backToJobs')}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t('coverLetterMessages')}</h1>
        {data ? (
          <p className="mt-1 text-sm text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
            {data.job_company ? `${data.job_title} · ${data.job_company}` : data.job_title}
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
      ) : !data ? (
        <p className="text-sm text-[var(--color-text-secondary)]">{t('loadingYourLetters')}</p>
      ) : (
        <>
          <div className="space-y-1">
            <p className="text-sm text-[var(--color-text-secondary)]">
              {t('everythingIsWrittenOnlyFromYour')}
            </p>
            <AiUsageNote usage={usage} />
          </div>
          {data.resumes.length === 0 ? (
            <FormMessage tone="error">
              {t.rich('youHaveNoResumeYetAdd', {
                link: (chunks) => (
                  <Link href="/app/resumes" className="underline">
                    {chunks}
                  </Link>
                ),
              })}
            </FormMessage>
          ) : null}
          <Tabs defaultValue="cover_letter">
            <TabsList>
              {KINDS.map((kind) => (
                <TabsTrigger key={kind.value} value={kind.value}>
                  {kind.tab}
                </TabsTrigger>
              ))}
            </TabsList>
            {KINDS.map((kind) => (
              // Kept in the page, so that switching tabs does not lose an edit.
              <TabsContent
                key={kind.value}
                value={kind.value}
                forceMount
                className="pt-4 data-[state=inactive]:hidden"
              >
                <LetterPanel
                  kind={kind}
                  jobId={jobId}
                  data={data}
                  letter={data.letters.find((item) => item.kind === kind.value) ?? null}
                  canUseAi={usage?.remaining !== 0}
                  onChanged={(next) => {
                    change(kind.value, next);
                  }}
                  onUsed={refreshUsage}
                  onDirty={markDirty[kind.value]}
                />
              </TabsContent>
            ))}
          </Tabs>
        </>
      )}
    </div>
  );
}
