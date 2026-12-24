'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FilePlus2, FileText, Trash2, UploadCloud } from 'lucide-react';
import { Badge, Button, Input } from '@resumeai/ui';

import {
  createBlankResume,
  deleteResume,
  importResumeFile,
  importResumeText,
  listResumes,
  ResumeApiError,
  type ResumeSummary,
} from '@/lib/resumes-api';

export default function ResumesPage(): React.ReactElement {
  const router = useRouter();
  const [resumes, setResumes] = React.useState<ResumeSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [pastedText, setPastedText] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [warnings, setWarnings] = React.useState<string[]>([]);

  async function refresh(): Promise<void> {
    setLoading(true);
    try {
      const items = await listResumes();
      setResumes(items);
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : 'Unable to load resumes.');
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    void refresh();
  }, []);

  async function handleStartBlank(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const created = await createBlankResume(title.trim() || 'Untitled Resume');
      router.push(`/app/resumes/${created.id}`);
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : 'Could not create blank resume.');
      setBusy(false);
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const result = await importResumeFile(file, title);
      if (result.warnings.length > 0) setWarnings(result.warnings);
      if (result.resume) {
        router.push(`/app/resumes/${result.resume.id}`);
      }
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : 'Import failed. Please try again.');
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  }

  async function handlePasteImport(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (!pastedText.trim()) return;
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const result = await importResumeText(pastedText, title);
      if (result.warnings.length > 0) setWarnings(result.warnings);
      if (result.resume) {
        router.push(`/app/resumes/${result.resume.id}`);
      }
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : 'Import failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string): Promise<void> {
    setError(null);
    try {
      await deleteResume(id);
      setResumes((prev) => prev.filter((item) => item.id !== id));
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : 'Could not delete resume.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Resumes
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Import a PDF, scanned PDF, DOCX, LinkedIn export ZIP, or paste text—or start blank.
          </p>
        </div>
        <Button
          type="button"
          disabled={busy}
          onClick={() => {
            void handleStartBlank();
          }}
          className="gap-2"
        >
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          Start Blank
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </div>
      ) : null}

      {warnings.length > 0 ? (
        <div className="rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">
            Upload Resume File
          </h2>
          <div className="space-y-4">
            <Input
              placeholder="Optional document title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
              }}
            />
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-md)] border-2 border-dashed border-[var(--color-border)] bg-[var(--color-surface-2)] px-6 py-8 text-center transition-colors hover:border-[var(--color-primary)]">
              <UploadCloud
                className="mb-2 h-7 w-7 text-[var(--color-primary)]"
                aria-hidden="true"
              />
              <span className="text-sm font-medium text-[var(--color-text)]">
                {busy ? 'Importing…' : 'Choose PDF, DOCX, LinkedIn ZIP, or TXT'}
              </span>
              <span className="mt-1 text-xs text-[var(--color-text-secondary)]">
                Parsed fields open side-by-side with source text for review.
              </span>
              <input
                type="file"
                accept=".pdf,.docx,.zip,.txt"
                disabled={busy}
                className="sr-only"
                onChange={(e) => {
                  void handleFileChange(e);
                }}
              />
            </label>
          </div>
        </section>

        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">
            Paste Resume Text
          </h2>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              void handlePasteImport(e);
            }}
          >
            <textarea
              rows={5}
              placeholder="Paste your resume text here…"
              className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-text)]"
              value={pastedText}
              onChange={(e) => {
                setPastedText(e.target.value);
              }}
            />
            <Button type="submit" variant="outline" disabled={busy || !pastedText.trim()}>
              {busy ? 'Structuring…' : 'Parse & Review Text'}
            </Button>
          </form>
        </section>
      </div>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">Your Resumes</h2>
        <div>
          {loading ? (
            <p className="text-sm text-[var(--color-text-secondary)]">Loading…</p>
          ) : resumes.length === 0 ? (
            <p className="text-sm text-[var(--color-text-secondary)]">
              No resumes yet. Upload a file, paste text, or click <strong>Start Blank</strong>.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--color-border)]">
              {resumes.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <Link
                      href={`/app/resumes/${item.id}`}
                      className="flex items-center gap-2 text-sm font-medium text-[var(--color-text)] hover:text-[var(--color-primary)]"
                    >
                      <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.title}</span>
                    </Link>
                    <div className="mt-1 flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                      <Badge variant="outline">v{item.version}</Badge>
                      {item.source_type ? <span>{item.source_type}</span> : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${item.title}`}
                    className="text-[var(--color-text-secondary)] hover:text-red-600"
                    onClick={() => {
                      void handleDelete(item.id);
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
