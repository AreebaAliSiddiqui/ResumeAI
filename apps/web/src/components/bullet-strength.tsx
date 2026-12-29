'use client';

import * as React from 'react';
import { ArrowLeft, Check, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@resumeai/ui';

import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { FormMessage } from '@/components/form-message';
import { PrivacyShield } from '@/components/privacy-shield';
import {
  listBullets,
  rewriteBullet,
  type BulletLevel,
  type BulletRewrite,
  type BulletRewrites,
  type BulletStrength,
  type LocatedBullet,
} from '@/lib/bullets';
import { listJobs, type JobPostingSummary } from '@/lib/jobs-api';
import { ResumeApiError, type ResumeDocument } from '@/lib/resumes-api';

const NO_JOB = 'none';
const LEVELS: Record<
  BulletLevel,
  { label: string; variant: 'success' | 'warning' | 'danger'; className: string }
> = {
  strong: {
    label: 'Strong',
    variant: 'success',
    className: 'bg-[var(--color-success-soft)] text-[var(--color-success)]',
  },
  fair: {
    label: 'Fair',
    variant: 'warning',
    className: 'bg-[var(--color-warning-soft)] text-[var(--color-warning)]',
  },
  weak: {
    label: 'Weak',
    variant: 'danger',
    className: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]',
  },
};

interface BulletStrengthState {
  scores: Record<string, BulletStrength>;
  selectedId: string | null;
  select: (bulletId: string) => void;
}

/** Lets the pill on each bullet reach the scores without passing them through every section. */
export const BulletStrengthContext = React.createContext<BulletStrengthState | null>(null);

export function BulletStrengthPill({
  bulletId,
  label,
}: {
  bulletId: string;
  label: string;
}): React.ReactElement | null {
  const state = React.useContext(BulletStrengthContext);
  const strength = state?.scores[bulletId];
  if (!state || !strength) return null;
  const level = LEVELS[strength.level];
  return (
    <button
      type="button"
      aria-label={`${label} strength: ${String(strength.score)} of 100, ${level.label.toLowerCase()}`}
      aria-pressed={state.selectedId === bulletId}
      className={`inline-flex h-6 items-center rounded-[var(--radius-full)] px-2.5 text-xs font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)] aria-pressed:ring-2 aria-pressed:ring-current ${level.className}`}
      onClick={() => {
        state.select(bulletId);
      }}
    >
      {strength.score}
    </button>
  );
}

interface RewriteEntry {
  /** What the rewrites were made for. They no longer count when it changes. */
  source: string;
  jobId: string;
  running: boolean;
  result: BulletRewrites | null;
  error: string | null;
}

export interface BulletRewritesState {
  entries: Record<string, RewriteEntry>;
  run: (doc: ResumeDocument, bullet: LocatedBullet, jobId: string) => Promise<void>;
}

/** Kept by the editor, so that a paid result survives a look at the preview. */
export function useBulletRewrites(): BulletRewritesState {
  const [entries, setEntries] = React.useState<Record<string, RewriteEntry>>({});
  const run = React.useCallback(
    async (doc: ResumeDocument, bullet: LocatedBullet, jobId: string): Promise<void> => {
      const entry = { source: bullet.text, jobId, running: true, result: null, error: null };
      setEntries((prev) => ({ ...prev, [bullet.id]: entry }));
      let done: Partial<RewriteEntry>;
      try {
        done = { result: await rewriteBullet(doc, bullet.id, jobId) };
      } catch (err: unknown) {
        done = {
          error:
            err instanceof ResumeApiError
              ? err.message
              : 'Could not rewrite this bullet. Try again.',
        };
      }
      setEntries((prev) => ({ ...prev, [bullet.id]: { ...entry, ...done, running: false } }));
    },
    [],
  );
  return React.useMemo(() => ({ entries, run }), [entries, run]);
}

function plainText(html: string): string {
  // Only parsed, never added to the page.
  return new DOMParser().parseFromString(html, 'text/html').body.textContent;
}

function Criteria({ strength }: { strength: BulletStrength }): React.ReactElement {
  return (
    <ul className="space-y-3">
      {strength.criteria.map((item) => (
        <li key={item.key} className="space-y-1">
          <div className="flex justify-between gap-2 text-sm">
            <span className="font-medium text-[var(--color-text)]">{item.label}</span>
            <span className="text-xs text-[var(--color-text-secondary)]">
              {item.score} / {item.max_score}
            </span>
          </div>
          <Progress
            aria-label={item.label}
            className="h-1.5"
            value={(item.score / item.max_score) * 100}
            variant={LEVELS[item.level].variant}
          />
          <p className="text-xs text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
            {item.message}
          </p>
        </li>
      ))}
    </ul>
  );
}

function RewriteCard({
  rewrite,
  onApply,
}: {
  rewrite: BulletRewrite;
  onApply: () => void;
}): React.ReactElement {
  const passed = rewrite.status === 'passed';
  return (
    <li className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant={passed ? 'success' : 'danger'}>
          {passed ? (
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
          )}
          {passed
            ? 'Passed Truth Guard'
            : rewrite.status === 'blocked'
              ? 'Blocked by Truth Guard'
              : 'Not checked'}
        </Badge>
        <span className="text-xs text-[var(--color-text-secondary)]">
          Strength {rewrite.strength.score}
        </span>
      </div>
      <p
        className={`text-sm [overflow-wrap:anywhere] ${passed ? 'text-[var(--color-text)]' : 'text-[var(--color-text-secondary)] line-through'}`}
      >
        {rewrite.text}
      </p>
      {passed ? (
        <>
          {rewrite.rationale ? (
            <p className="text-xs text-[var(--color-text-secondary)]">{rewrite.rationale}</p>
          ) : null}
          <Button type="button" size="sm" variant="primary" onClick={onApply}>
            <Check className="h-4 w-4" aria-hidden="true" />
            Use this rewrite
          </Button>
        </>
      ) : rewrite.status === 'blocked' ? (
        <ul className="space-y-1 text-xs text-[var(--color-danger)]">
          {rewrite.flags.map((flag) => (
            <li key={`${flag.kind}-${flag.value}`} className="[overflow-wrap:anywhere]">
              <strong>{flag.value}</strong>: {flag.reason}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-[var(--color-text-secondary)]">
          Truth Guard could not check this one, so it cannot be used. Try again in a minute.
        </p>
      )}
    </li>
  );
}

interface BulletStrengthPanelProps {
  doc: ResumeDocument;
  jobId: string;
  onSelectJob: (jobId: string) => void;
  rewrites: BulletRewritesState;
  onSelect: (bulletId: string | null) => void;
  onApply: (bulletId: string, text: string) => void;
}

export function BulletStrengthPanel({
  doc,
  jobId,
  onSelectJob,
  rewrites,
  onSelect,
  onApply,
}: BulletStrengthPanelProps): React.ReactElement {
  const state = React.useContext(BulletStrengthContext);
  const scores = state?.scores ?? {};
  const { usage, refreshUsage } = useAiUsage();
  const [jobs, setJobs] = React.useState<JobPostingSummary[]>([]);
  const [appliedText, setAppliedText] = React.useState<string | null>(null);
  const jobFieldId = React.useId();

  React.useEffect(() => {
    let active = true;
    listJobs().then(
      (loaded) => {
        if (active) setJobs(loaded);
      },
      () => {
        // Scores still work without a job.
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const bullets = listBullets(doc);
  const bullet = bullets.find((item) => item.id === state?.selectedId) ?? null;
  const strength = bullet ? scores[bullet.id] : undefined;
  const saved = bullet ? rewrites.entries[bullet.id] : undefined;
  const entry = saved?.source === bullet?.text && saved?.jobId === jobId ? saved : undefined;
  const privacy = entry?.result?.privacy;
  const running = saved?.running ?? false;
  const ranked = bullets
    .flatMap((item) => {
      const found = scores[item.id];
      return found ? [{ ...item, strength: found }] : [];
    })
    .sort((a, b) => a.strength.score - b.strength.score);

  return (
    <section
      aria-labelledby="bullet-strength-heading"
      className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto"
    >
      <h2 id="bullet-strength-heading" className="text-base font-semibold text-[var(--color-text)]">
        Bullet Strength
      </h2>
      <div>
        <label htmlFor={jobFieldId} className="mb-1 block text-xs font-medium">
          Compare with job
        </label>
        <Select
          value={jobId || NO_JOB}
          onValueChange={(value) => {
            onSelectJob(value === NO_JOB ? '' : value);
          }}
        >
          <SelectTrigger id={jobFieldId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_JOB}>No job selected</SelectItem>
            {jobs.map((job) => (
              <SelectItem key={job.id} value={job.id}>
                {job.company ? `${job.title} · ${job.company}` : job.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {jobId ? null : (
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
            Choose a saved job to score relevance too.
          </p>
        )}
      </div>

      {bullet ? (
        <>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
            onClick={() => {
              onSelect(null);
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All bullets
          </button>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[var(--color-text)]">{bullet.label}</h3>
            <p className="text-sm text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
              {plainText(bullet.text) || 'This bullet is empty.'}
            </p>
          </div>
          {strength ? (
            <>
              <p className="flex items-center gap-2">
                <span
                  data-testid="bullet-strength-score"
                  className="text-3xl font-semibold text-[var(--color-text)]"
                >
                  {strength.score}
                </span>
                <span className="text-sm text-[var(--color-text-secondary)]">/ 100</span>
                <Badge variant={LEVELS[strength.level].variant}>
                  {LEVELS[strength.level].label}
                </Badge>
              </p>
              <Criteria strength={strength} />
              <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
                <Button
                  type="button"
                  size="sm"
                  disabled={running || usage?.remaining === 0}
                  onClick={() => {
                    setAppliedText(null);
                    void rewrites.run(doc, bullet, jobId).finally(refreshUsage);
                  }}
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {running ? 'Writing and checking…' : 'Suggest rewrites'}
                </Button>
                <AiUsageNote usage={usage} />
              </div>
            </>
          ) : null}
          <div role="status" className="space-y-3 empty:hidden">
            {appliedText !== null && appliedText === bullet.text ? (
              <FormMessage tone="success">
                Rewrite applied. Undo brings the old one back.
              </FormMessage>
            ) : null}
            {entry?.result?.rewrites.length === 0 ? (
              <p className="text-sm text-[var(--color-text-secondary)]">
                No better wording was found. Adding a real result will help the most.
              </p>
            ) : null}
          </div>
          {entry?.error ? <FormMessage tone="error">{entry.error}</FormMessage> : null}
          {entry?.result && privacy ? (
            <>
              {/<(?:strong|b|em|i|a)[\s>]/.test(bullet.text) ? (
                <p className="text-xs text-[var(--color-text-secondary)]">
                  A rewrite replaces the bold, italics and links in this bullet.
                </p>
              ) : null}
              <ul aria-label="Suggested rewrites" className="space-y-3">
                {entry.result.rewrites.map((rewrite) => (
                  <RewriteCard
                    key={rewrite.text}
                    rewrite={rewrite}
                    onApply={() => {
                      setAppliedText(rewrite.text);
                      onApply(bullet.id, rewrite.text);
                    }}
                  />
                ))}
              </ul>
              <PrivacyShield
                key={bullet.id}
                redactions={privacy.redactions}
                loadReport={() => Promise.resolve(privacy)}
              />
            </>
          ) : null}
        </>
      ) : ranked.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
            Weakest first
          </h3>
          <ul className="space-y-2">
            {ranked.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="flex w-full items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-left hover:border-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
                  onClick={() => {
                    onSelect(item.id);
                  }}
                >
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-[var(--color-primary)]">
                      {item.label}
                    </span>
                    <span className="line-clamp-2 text-sm text-[var(--color-text)] [overflow-wrap:anywhere]">
                      {plainText(item.text)}
                    </span>
                  </span>
                  <Badge variant={LEVELS[item.strength.level].variant}>{item.strength.score}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {bullets.some((item) => item.text)
            ? 'Scores appear here in a moment. They need a connection.'
            : 'Add a bullet to a role, project or volunteering entry to see its score.'}
        </p>
      )}
    </section>
  );
}
