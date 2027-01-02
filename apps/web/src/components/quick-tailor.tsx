'use client';

import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import {
  Badge,
  Button,
  FileDropzone,
  Progress,
  Stepper,
  Textarea,
  type StepItem,
} from '@resumeai/ui';
import { Download, Loader2, Plus, RefreshCw, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';

import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { Tip } from '@/components/onboarding/tip';
import { PrivacyShield } from '@/components/privacy-shield';
import { formatTime, getTailorPrivacyReport } from '@/lib/ai';
import { authClient } from '@/lib/auth-client';
import { useLanguageOptions, type TailorLanguage } from '@/lib/languages';
import {
  callTailorApi,
  isFinished,
  streamJob,
  TailorApiError,
  uploadToStorage,
  type TailorJob,
} from '@/lib/tailor-api';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_JD_CHARS = 15000;
const MIN_JD_CHARS = 20;
const ACTIVE_JOB_STORAGE_KEY = 'tailor_active_job_id';
/** Download links work for an hour; older ones are renewed when they are clicked. */
const LINK_REFRESH_MS = 50 * 60 * 1000;
const MAX_RECONNECT_DELAY_MS = 10_000;

const CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const STAGE_TEXT: Record<string, string> = {
  get reading() {
    return translate('QuickTailor.readingYourResume');
  },
  get tailoring() {
    return translate('QuickTailor.tailoringItToTheJobDescription');
  },
  get rendering() {
    return translate('QuickTailor.creatingYourPdfAndDocxFiles');
  },
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : translate('QuickTailor.somethingWentWrongPleaseTryAgain');
}

function getFileError(file: File): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!(extension in CONTENT_TYPES)) {
    return translate('QuickTailor.unsupportedFileTypePleaseUploadA');
  }
  if (file.size === 0) {
    return translate('QuickTailor.thisFileIsEmptyPleaseChoose');
  }
  return file.size > MAX_UPLOAD_BYTES ? translate('QuickTailor.fileExceedsThe10MbUpload') : null;
}

function getSteps(job: TailorJob | null, upload: StepItem['status']): StepItem[] {
  const order = ['reading', 'tailoring', 'done'];
  const position =
    job?.status === 'done'
      ? order.length
      : order.indexOf(job?.stage === 'reading' ? 'reading' : 'tailoring');
  const statusOf = (index: number): StepItem['status'] => {
    if (!job || index > position) return 'upcoming';
    if (index < position) return 'complete';
    return job.status === 'failed' ? 'error' : 'current';
  };
  return [
    {
      id: 'uploading',
      label: translate('QuickTailor.uploading'),
      status: job ? 'complete' : upload,
    },
    { id: 'reading', label: translate('QuickTailor.reading'), status: statusOf(0) },
    { id: 'tailoring', label: translate('QuickTailor.tailoring'), status: statusOf(1) },
    { id: 'done', label: translate('QuickTailor.done'), status: statusOf(2) },
  ];
}

/** Keeps the job in the address, so a reload or a bookmark opens it again. */
function showJobInAddress(jobId: string | null) {
  window.history.replaceState(null, '', jobId ? `/app/tailor?job=${jobId}` : '/app/tailor');
}

export function QuickTailor() {
  const t = useTranslations('QuickTailor');
  const jobParam = useSearchParams().get('job');
  const { data: session, isPending: sessionPending } = authClient.useSession();

  const [file, setFile] = useState<File | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [jobDescription, setJobDescription] = useState('');
  const [language, setLanguage] = useState<TailorLanguage>('auto');
  const languages = useLanguageOptions();
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<TailorJob | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const linksSignedAt = useRef(0);
  const { usage, refreshUsage } = useAiUsage();

  // Opens the job in the address, or one still running from an earlier visit.
  useEffect(() => {
    const id = jobParam ?? sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    setJobId(id);
    setJob((current) => (current?.id === id ? current : null));
  }, [jobParam]);

  // Follows the job until it finishes, reconnecting whenever the stream ends early.
  useEffect(() => {
    if (!jobId) return;
    const controller = new AbortController();
    const { signal } = controller;

    const follow = async () => {
      let failures = 0;
      for (;;) {
        try {
          const finished = await streamJob(jobId, signal, (update) => {
            failures = 0;
            linksSignedAt.current = Date.now();
            setReconnecting(false);
            setJob(update);
          });
          if (finished) {
            sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
            // A failed job gives its run back.
            refreshUsage();
            return;
          }
        } catch (error) {
          if (signal.aborted) return;
          const status = error instanceof TailorApiError ? error.status : 0;
          if (status === 404 || status === 422 || status === 401) {
            sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
            setReconnecting(false);
            setJobId(null);
            setJob(null);
            if (status !== 401) showJobInAddress(null);
            setActionError(
              status === 401 ? getErrorMessage(error) : t('thatTailoringJobCouldNotBe'),
            );
            return;
          }
          setReconnecting(true);
        }
        const delay = Math.min(1000 * 2 ** failures, MAX_RECONNECT_DELAY_MS);
        failures += 1;
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (signal.aborted) return;
      }
    };

    void follow();
    return () => {
      controller.abort();
      setReconnecting(false);
    };
  }, [jobId, attempt, refreshUsage]);

  const running = Boolean(jobId) && !(job && isFinished(job));
  const uploading = uploadPercent !== null && !fileId;
  const failed = job?.status === 'failed';
  const errorMessage =
    actionError ?? (failed ? (job.error_message ?? t('tailoringFailedPleaseRetry')) : null);
  const noRunsLeft = usage?.remaining === 0;
  const jdLength = jobDescription.trim().length;

  function clearJob() {
    sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    setJobId(null);
    setJob(null);
    setActionError(null);
    showJobInAddress(null);
  }

  function openJob(next: TailorJob) {
    sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, next.id);
    setJob(next);
    setJobId(next.id);
    setAttempt((count) => count + 1);
    showJobInAddress(next.id);
  }

  async function handleFileSelect(selected: File) {
    clearJob();
    setFile(null);
    setFileId(null);
    setUploadPercent(null);
    const fileError = getFileError(selected);
    setUploadError(fileError);
    if (fileError) return;

    const contentType = CONTENT_TYPES[selected.name.split('.').pop()?.toLowerCase() ?? ''] ?? '';
    setFile(selected);
    setUploadPercent(0);
    try {
      const presign = (await (
        await callTailorApi('/uploads/presign', {
          method: 'POST',
          body: { filename: selected.name, content_type: contentType, size_bytes: selected.size },
        })
      ).json()) as { object_key: string; upload_url: string };
      await uploadToStorage(presign.upload_url, selected, contentType, setUploadPercent);
      const confirmed = (await (
        await callTailorApi('/uploads/confirm', {
          method: 'POST',
          body: {
            object_key: presign.object_key,
            original_filename: selected.name,
            content_type: contentType,
          },
        })
      ).json()) as { id: string };
      setUploadPercent(100);
      setFileId(confirmed.id);
    } catch (error) {
      setFile(null);
      setUploadPercent(null);
      setUploadError(getErrorMessage(error));
    }
  }

  async function handleStart(event: FormEvent) {
    event.preventDefault();
    if (!fileId || jdLength < MIN_JD_CHARS || running || submitting || noRunsLeft) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const response = await callTailorApi('/tailor/jobs', {
        method: 'POST',
        body: { file_id: fileId, job_description: jobDescription.trim(), language },
      });
      openJob((await response.json()) as TailorJob);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      refreshUsage();
      setSubmitting(false);
    }
  }

  async function handleRetry(failedJobId: string) {
    setActionError(null);
    setSubmitting(true);
    try {
      const response = await callTailorApi(`/tailor/jobs/${failedJobId}/retry`, { method: 'POST' });
      openJob((await response.json()) as TailorJob);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      refreshUsage();
      setSubmitting(false);
    }
  }

  async function handleDownload(event: MouseEvent, format: string) {
    if (!job || Date.now() - linksSignedAt.current < LINK_REFRESH_MS) return;
    event.preventDefault();
    try {
      const response = await callTailorApi(`/tailor/jobs/${job.id}`);
      const fresh = (await response.json()) as TailorJob;
      linksSignedAt.current = Date.now();
      setJob(fresh);
      const output = fresh.outputs.find((item) => item.format === format);
      if (output) window.location.assign(output.download_url);
    } catch (error) {
      setActionError(getErrorMessage(error));
    }
  }

  const uploadStatus = uploadError
    ? 'error'
    : fileId
      ? 'complete'
      : uploading
        ? 'current'
        : 'upcoming';

  const statusText = reconnecting
    ? t('connectionLostReconnecting')
    : !job
      ? t('loadingYourJob')
      : job.status === 'queued'
        ? job.run_after
          ? t('allAiProvidersAreBusyYour', { runAfter: formatTime(job.run_after) })
          : t('waitingToStart')
        : (STAGE_TEXT[job.stage] ?? t('workingOnYourResume'));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">
            {t('quickTailor')}
          </h1>
          <Badge variant="gold">{t('pdfDocx')}</Badge>
        </div>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          {t('uploadYourResumePasteTheTarget')}
        </p>
      </div>

      <Tip id="tailor" />

      {!sessionPending && !session ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-4 py-3 text-sm text-[var(--color-text)]">
          <span>{t('signInToUploadAndTailor')}</span>
          <Button asChild size="sm">
            <Link href="/sign-in">{t('signIn')}</Link>
          </Button>
        </div>
      ) : null}

      <section
        aria-label={t('progress')}
        className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-xs)]"
      >
        <Stepper steps={getSteps(job, uploadStatus)} />
        <div role="status">
          {running ? (
            <p className="mt-4 flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              {statusText}
            </p>
          ) : null}
        </div>
      </section>

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          <span>{errorMessage}</span>
          {failed ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting || noRunsLeft}
              onClick={() => {
                void handleRetry(job.id);
              }}
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('retry')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {job?.status === 'done' ? (
        <section
          aria-label={t('tailoredResult')}
          className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-xs)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--color-text)]">
                {t('yourTailoredResumeIsReady')}
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)]">
                {t('checkItBeforeYouSendIt')}
              </p>
              {job.redactions ? (
                <div className="mt-2">
                  <PrivacyShield
                    key={job.id}
                    redactions={job.redactions}
                    loadReport={() => getTailorPrivacyReport(job.id)}
                  />
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {job.outputs.map((output) => (
                <Button key={output.format} asChild variant="outline" size="sm" className="gap-1.5">
                  <a
                    href={output.download_url}
                    download={output.filename}
                    onClick={(event) => {
                      void handleDownload(event, output.format);
                    }}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {t('downloadFormat', { format: output.format.toUpperCase() })}
                  </a>
                </Button>
              ))}
            </div>
          </div>

          {job.tailored_preview ? (
            <div
              role="region"
              aria-label={t('resumePreview')}
              tabIndex={0}
              className="max-h-[32rem] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-sm leading-relaxed break-words whitespace-pre-wrap text-[var(--color-text)]"
            >
              {job.tailored_preview}
            </div>
          ) : null}

          {job.gaps.length > 0 ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--color-gold)] bg-[var(--color-gold)]/15 px-4 py-3 text-sm text-[var(--color-text)]">
              <h3 className="font-medium">{t('notFoundInYourResume')}</h3>
              <p className="mt-1">{t('theJobAsksForTheseAnd')}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {job.gaps.map((gap) => (
                  <li key={gap}>{gap}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <Button type="button" onClick={clearJob} className="gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('tailorForAnotherJob')}
          </Button>
        </section>
      ) : (
        <form
          onSubmit={(event) => {
            void handleStart(event);
          }}
          className="space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-xs)]"
        >
          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--color-text)]">
              {t('n1UploadResumePdfOrDocx')}
            </p>
            <FileDropzone
              accept=".pdf,.docx"
              maxSizeBytes={MAX_UPLOAD_BYTES}
              disabled={running}
              loading={uploading}
              error={uploadError ?? undefined}
              fileName={file?.name}
              onFileSelect={(selected) => {
                void handleFileSelect(selected);
              }}
            />
            {uploadPercent !== null ? (
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-xs text-[var(--color-text-secondary)]">
                  <span>
                    {fileId
                      ? t('uploadConfirmed')
                      : uploadPercent === 100
                        ? t('checkingYourFile')
                        : t('uploading2')}
                  </span>
                  <span>{uploadPercent}%</span>
                </div>
                <Progress value={uploadPercent} aria-label={t('uploadProgress')} />
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <label
                htmlFor="tailor-jd"
                className="block text-sm font-medium text-[var(--color-text)]"
              >
                {t('n2TargetJobDescription')}
              </label>
              <span className="text-xs text-[var(--color-text-secondary)]">
                {t('countMaxjdcharsCharacters', {
                  count: jobDescription.length.toLocaleString('en-US'),
                  maxJdChars: MAX_JD_CHARS.toLocaleString('en-US'),
                })}
              </span>
            </div>
            <Textarea
              id="tailor-jd"
              rows={6}
              maxLength={MAX_JD_CHARS}
              disabled={running}
              aria-describedby="tailor-hint"
              placeholder={t('pasteTheJobDescriptionRequiredSkills')}
              value={jobDescription}
              onChange={(event) => {
                setJobDescription(event.target.value);
              }}
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="tailor-language"
              className="block text-sm font-medium text-[var(--color-text)]"
            >
              {t('n3Language')}
            </label>
            <select
              id="tailor-language"
              value={language}
              disabled={running}
              onChange={(event) => {
                setLanguage(event.target.value as TailorLanguage);
              }}
              className="h-10 w-full max-w-xs rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
            >
              <option value="auto">{t('sameAsResume')}</option>
              {languages.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              disabled={!fileId || jdLength < MIN_JD_CHARS || submitting || running || noRunsLeft}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {submitting ? t('starting') : running ? t('tailoring2') : t('tailorResume')}
            </Button>
            <p id="tailor-hint" className="text-xs text-[var(--color-text-secondary)]">
              {running
                ? t('youCanLeaveThisPageYour')
                : !fileId
                  ? t('uploadAResumeToContinue')
                  : jdLength < MIN_JD_CHARS
                    ? t('addAJobDescriptionOfAt', { minJdChars: MIN_JD_CHARS })
                    : ''}
            </p>
          </div>
          <AiUsageNote usage={usage} />
        </form>
      )}
    </div>
  );
}
