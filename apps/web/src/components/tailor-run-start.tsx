'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@resumeai/ui';

import {
  createTailorRun,
  listTailorRuns,
  type TailorLength,
  type TailorRun,
  type TailorTone,
} from '@/lib/tailor-runs-api';
import { listResumes, type ResumeSummary } from '@/lib/resumes-api';
import { listJobs, type JobPostingSummary } from '@/lib/jobs-api';

export function TailorRunStart() {
  const router = useRouter();
  const [resumes, setResumes] = useState<ResumeSummary[]>([]);
  const [jobs, setJobs] = useState<JobPostingSummary[]>([]);
  const [runs, setRuns] = useState<TailorRun[]>([]);
  const [resumeId, setResumeId] = useState('');
  const [jobId, setJobId] = useState('');
  const [tone, setTone] = useState<TailorTone>('balanced');
  const [length, setLength] = useState<TailorLength>('same');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [r, j, tr] = await Promise.all([listResumes(), listJobs(), listTailorRuns()]);
        if (!active) return;
        setResumes(r);
        setJobs(j);
        setRuns(tr);
        if (r[0]) setResumeId(r[0].id);
        if (j[0]) setJobId(j[0].id);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load resumes or jobs.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resumeId || !jobId) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await createTailorRun({
        resume_id: resumeId,
        job_posting_id: jobId,
        tone,
        length,
      });
      router.push(`/app/tailor/runs/${encodeURIComponent(created.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start tailor run.');
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Start tailor run"
      className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:p-6"
    >
      <div>
        <h1 className="text-xl font-semibold text-[var(--color-text)]">Tailor runs</h1>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          Pick a resume and a saved job posting to generate bullet-by-bullet proposals verified by
          Truth Guard.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-[var(--color-danger)] bg-[var(--color-danger-soft)] p-3 text-sm text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}

      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="flex flex-col gap-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <label className="flex flex-col gap-1 text-sm text-[var(--color-text)]">
          Resume
          <select
            value={resumeId}
            onChange={(e) => {
              setResumeId(e.target.value);
            }}
            disabled={loading || resumes.length === 0}
            className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)]"
          >
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm text-[var(--color-text)]">
          Job posting
          <select
            value={jobId}
            onChange={(e) => {
              setJobId(e.target.value);
            }}
            disabled={loading || jobs.length === 0}
            className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)]"
          >
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.company ? `${j.title} — ${j.company}` : j.title}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-[var(--color-text)]">
            Tone
            <select
              value={tone}
              onChange={(e) => {
                setTone(e.target.value as TailorTone);
              }}
              className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)]"
            >
              <option value="concise">Concise</option>
              <option value="balanced">Balanced</option>
              <option value="confident">Confident</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-[var(--color-text)]">
            Length
            <select
              value={length}
              onChange={(e) => {
                setLength(e.target.value as TailorLength);
              }}
              className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)]"
            >
              <option value="shorter">Shorter</option>
              <option value="same">Same</option>
              <option value="longer">Longer</option>
            </select>
          </label>
        </div>

        <div>
          <Button type="submit" disabled={loading || submitting || !resumeId || !jobId}>
            {submitting ? 'Starting…' : 'Start tailor run'}
          </Button>
        </div>
      </form>

      {runs.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-[var(--color-text)]">Recent runs</h2>
          <ul className="flex flex-col gap-2">
            {runs.map((tr) => (
              <li
                key={tr.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm"
              >
                <span className="text-[var(--color-text)]">
                  {tr.tone} · {tr.length} · {tr.status}
                </span>
                <Link
                  href={`/app/tailor/runs/${encodeURIComponent(tr.id)}`}
                  className="font-medium underline text-[var(--color-text)]"
                >
                  Open review
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
