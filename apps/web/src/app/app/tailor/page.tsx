'use client';

import {
  Badge,
  Button,
  FileDropzone,
  Progress,
  Stepper,
  Textarea,
  type StepItem,
} from '@resumeai/ui';
import { Download, RefreshCw, Sparkles } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_JD_CHARS = 15000;
const ACTIVE_JOB_STORAGE_KEY = 'tailor_active_job_id';

interface TailorOutput {
  format: string;
  filename: string;
  download_url: string;
}

interface TailorJobState {
  id: string;
  status: string;
  stage: string;
  progress: number;
  error_message: string | null;
  tailored_preview: string | null;
  outputs: TailorOutput[];
}

function getApiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  try {
    const resp = await fetch('/api/auth/token');
    if (!resp.ok) return {};
    const data = (await resp.json()) as { token?: string };
    return data.token ? { Authorization: `Bearer ${data.token}` } : {};
  } catch {
    return {};
  }
}

function uploadWithProgress(
  uploadUrl: string,
  file: File,
  contentType: string,
  onProgress: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Storage upload failed (${String(xhr.status)})`));
      }
    };
    xhr.onerror = () => {
      reject(new Error('Network error while uploading file to storage.'));
    };
    xhr.send(file);
  });
}

function QuickTailorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadedFileId, setUploadedFileId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [jobDescription, setJobDescription] = useState('');
  const [job, setJob] = useState<TailorJobState | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const attachJobStream = useCallback(async (jobId: string) => {
    const controller = new AbortController();
    try {
      const headers = await getBearerHeaders();
      const resp = await fetch(`${getApiBase()}/v1/tailor/jobs/${jobId}/events`, {
        headers,
        signal: controller.signal,
      });
      if (!resp.ok || !resp.body) {
        return;
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (let next = await reader.read(); !next.done; next = await reader.read()) {
        buffer += decoder.decode(next.value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';
        for (const frame of frames) {
          const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
          if (!dataLine) continue;
          const parsed = JSON.parse(dataLine.slice(6)) as TailorJobState;
          setJob(parsed);
          if (parsed.status === 'failed') {
            setJobError(parsed.error_message || 'Tailoring failed. Please retry.');
          }
          if (parsed.status === 'done' || parsed.status === 'failed') {
            sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
          }
        }
      }
    } catch {
      // Connection closed or aborted
    }
    return () => {
      controller.abort();
    };
  }, []);

  // Resume mid-process job on reload
  useEffect(() => {
    const queryJobId = searchParams.get('job');
    const savedJobId =
      queryJobId ||
      (typeof window !== 'undefined' ? sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY) : null);
    if (!savedJobId) return;

    void (async () => {
      try {
        const headers = await getBearerHeaders();
        const resp = await fetch(`${getApiBase()}/v1/tailor/jobs/${savedJobId}`, { headers });
        if (!resp.ok) return;
        const snapshot = (await resp.json()) as TailorJobState;
        setJob(snapshot);
        if (snapshot.status === 'failed') {
          setJobError(snapshot.error_message || 'Tailoring failed. Please retry.');
        } else if (snapshot.status !== 'done') {
          void attachJobStream(snapshot.id);
        }
      } catch {
        // Ignore stale job
      }
    })();
  }, [attachJobStream, searchParams]);

  async function handleFileSelect(file: File) {
    setUploadError(null);
    setJobError(null);
    setUploadedFileId(null);
    setUploadProgress(0);

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'pdf' && ext !== 'docx') {
      setUploadError('Unsupported file type. Please upload a PDF or DOCX file.');
      return;
    }
    if (file.size === 0) {
      setUploadError('Selected file is empty. Please choose a valid resume.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('File exceeds the 10 MB upload limit.');
      return;
    }

    const contentType =
      ext === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    setSelectedFile(file);
    setUploading(true);
    try {
      const authHeaders = await getBearerHeaders();
      const presignResp = await fetch(`${getApiBase()}/v1/uploads/presign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          filename: file.name,
          content_type: contentType,
          size_bytes: file.size,
        }),
      });
      if (!presignResp.ok) {
        const errBody = (await presignResp.json().catch(() => ({}))) as { detail?: string };
        throw new Error(errBody.detail || 'Could not initialize upload.');
      }
      const presign = (await presignResp.json()) as {
        object_key: string;
        upload_url: string;
      };

      await uploadWithProgress(presign.upload_url, file, contentType, setUploadProgress);

      const confirmResp = await fetch(`${getApiBase()}/v1/uploads/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          object_key: presign.object_key,
          original_filename: file.name,
          content_type: contentType,
        }),
      });
      if (!confirmResp.ok) {
        const errBody = (await confirmResp.json().catch(() => ({}))) as { detail?: string };
        throw new Error(errBody.detail || 'File validation failed.');
      }
      const confirmed = (await confirmResp.json()) as { id: string };
      setUploadedFileId(confirmed.id);
    } catch (err) {
      setSelectedFile(null);
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleStartTailor(e: FormEvent) {
    e.preventDefault();
    if (!uploadedFileId || jobDescription.trim().length < 20) return;

    setJobError(null);
    setSubmitting(true);
    try {
      const authHeaders = await getBearerHeaders();
      const resp = await fetch(`${getApiBase()}/v1/tailor/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          file_id: uploadedFileId,
          job_description: jobDescription.trim(),
        }),
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { detail?: string };
        throw new Error(errBody.detail || 'Unable to start Quick Tailor job.');
      }
      const created = (await resp.json()) as TailorJobState;
      setJob(created);
      sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, created.id);
      router.replace(`/app/tailor?job=${created.id}`);
      void attachJobStream(created.id);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : 'Failed to start tailoring.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetry() {
    if (!job) return;
    setJobError(null);
    const authHeaders = await getBearerHeaders();
    const resp = await fetch(`${getApiBase()}/v1/tailor/jobs/${job.id}/retry`, {
      method: 'POST',
      headers: authHeaders,
    });
    if (resp.ok) {
      const retried = (await resp.json()) as TailorJobState;
      setJob(retried);
      sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, retried.id);
      void attachJobStream(retried.id);
    }
  }

  const stepperSteps: StepItem[] = useMemo(() => {
    const failed = job?.status === 'failed';
    const done = job?.status === 'done';
    const stage = job?.stage || '';

    const uploadStatus: StepItem['status'] = uploadError
      ? 'error'
      : uploadedFileId || job
        ? 'complete'
        : uploading
          ? 'current'
          : 'upcoming';

    const readingStatus: StepItem['status'] =
      failed && stage === 'reading'
        ? 'error'
        : done || stage === 'tailoring' || stage === 'rendering'
          ? 'complete'
          : job && (stage === 'reading' || job.status === 'queued')
            ? 'current'
            : 'upcoming';

    const tailoringStatus: StepItem['status'] =
      failed && (stage === 'tailoring' || stage === 'rendering')
        ? 'error'
        : done
          ? 'complete'
          : job && (stage === 'tailoring' || stage === 'rendering')
            ? 'current'
            : 'upcoming';

    const doneStatus: StepItem['status'] = done ? 'complete' : 'upcoming';

    return [
      { id: 'uploading', label: 'Uploading', status: uploadStatus },
      { id: 'reading', label: 'Reading', status: readingStatus },
      { id: 'tailoring', label: 'Tailoring', status: tailoringStatus },
      { id: 'done', label: 'Done', status: doneStatus },
    ];
  }, [job, uploadError, uploadedFileId, uploading]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">
              Quick Tailor
            </h1>
            <Badge variant="gold">PDF &amp; DOCX</Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Upload your resume, paste the target job description, and download tailored PDF and DOCX
            versions.
          </p>
        </div>
      </div>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-xs)]">
        <Stepper steps={stepperSteps} />
      </section>

      <form
        onSubmit={(e) => {
          void handleStartTailor(e);
        }}
        className="space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-xs)]"
      >
        <div className="space-y-2">
          <label className="block text-sm font-medium text-[var(--color-text)]">
            1. Upload Resume (PDF or DOCX, max 10 MB)
          </label>
          <FileDropzone
            accept=".pdf,.docx"
            maxSizeBytes={MAX_UPLOAD_BYTES}
            loading={uploading}
            error={uploadError ?? undefined}
            fileName={selectedFile?.name}
            onFileSelect={(file) => {
              void handleFileSelect(file);
            }}
          />
          {uploading || uploadProgress > 0 ? (
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-xs text-[var(--color-text-secondary)]">
                <span>{uploading ? 'Uploading directly to storage...' : 'Upload confirmed'}</span>
                <span>{uploadProgress}%</span>
              </div>
              <Progress value={uploadProgress} />
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="tailor-jd"
              className="block text-sm font-medium text-[var(--color-text)]"
            >
              2. Target Job Description
            </label>
            <span className="text-xs text-[var(--color-text-secondary)]">
              {jobDescription.length} / {MAX_JD_CHARS.toLocaleString()} characters
            </span>
          </div>
          <Textarea
            id="tailor-jd"
            rows={6}
            maxLength={MAX_JD_CHARS}
            placeholder="Paste the job description, required skills, and responsibilities..."
            value={jobDescription}
            onChange={(e) => {
              setJobDescription(e.target.value);
            }}
          />
        </div>

        {jobError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 px-4 py-3 text-sm text-[var(--color-danger)]"
          >
            <span>{jobError}</span>
            {job?.status === 'failed' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void handleRetry();
                }}
                className="gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            ) : null}
          </div>
        ) : null}

        <Button
          type="submit"
          disabled={!uploadedFileId || jobDescription.trim().length < 20 || submitting}
          className="gap-2"
        >
          <Sparkles className="h-4 w-4" />
          <span>{submitting ? 'Starting Quick Tailor...' : 'Tailor Resume'}</span>
        </Button>
      </form>

      {job?.status === 'done' ? (
        <section
          aria-label="Tailored result"
          className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-xs)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--color-text)]">
                Your Tailored Resume is Ready
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Download your updated resume in PDF or DOCX format.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {job.outputs.map((output) => (
                <Button key={output.format} asChild variant="outline" size="sm" className="gap-1.5">
                  <a href={output.download_url} download={output.filename}>
                    <Download className="h-4 w-4" />
                    Download {output.format.toUpperCase()}
                  </a>
                </Button>
              ))}
            </div>
          </div>

          {job.tailored_preview ? (
            <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4 font-sans text-sm leading-relaxed text-[var(--color-text)]">
              {job.tailored_preview}
            </pre>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

export default function QuickTailorPage() {
  return (
    <Suspense>
      <QuickTailorContent />
    </Suspense>
  );
}
