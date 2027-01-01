import { translate } from '@/i18n/translate';
import type { PrivacyReport } from './ai';
import { requestJson, type BulletItem, type ResumeDocument } from './resumes-api';
import type { TruthFlag } from './tailor-runs-api';

export type BulletLevel = 'strong' | 'fair' | 'weak';

export interface BulletCriterion {
  key: 'action_verb' | 'result' | 'relevance' | 'length';
  label: string;
  score: number;
  max_score: number;
  level: BulletLevel;
  message: string;
}

export interface BulletStrength {
  score: number;
  level: BulletLevel;
  criteria: BulletCriterion[];
  matched_terms: string[];
}

export interface BulletRewrite {
  text: string;
  rationale: string;
  /** Only a rewrite that passed Truth Guard may be applied. */
  status: 'passed' | 'blocked' | 'unverified';
  flags: TruthFlag[];
  strength: BulletStrength;
}

export interface BulletRewrites {
  original_text: string;
  original_strength: BulletStrength;
  rewrites: BulletRewrite[];
  privacy: PrivacyReport;
}

export interface LocatedBullet {
  id: string;
  text: string;
  /** The same name the editor uses, such as "Role 1 bullet 2". */
  label: string;
}

const BULLET_SECTIONS = [
  {
    section: 'work',
    get name() {
      return translate('LibBullets.role');
    },
  },
  {
    section: 'projects',
    get name() {
      return translate('LibBullets.project');
    },
  },
  {
    section: 'volunteer',
    get name() {
      return translate('LibBullets.volunteer');
    },
  },
] as const;

/** The name of a bullet in an entry, such as "Role 1". */
export function bulletLabel(entry: string, index: number): string {
  return translate('LibBullets.bulletLabel', { entry, number: index + 1 });
}

export function listBullets(doc: ResumeDocument): LocatedBullet[] {
  return BULLET_SECTIONS.flatMap(({ section, name }) =>
    doc[section].flatMap((entry, i) =>
      entry.highlights.map(({ id, text }, j) => ({
        id,
        text,
        label: bulletLabel(`${name} ${String(i + 1)}`, j),
      })),
    ),
  );
}

export function replaceBulletText(
  doc: ResumeDocument,
  bulletId: string,
  text: string,
): ResumeDocument {
  const replace = <T extends { highlights: BulletItem[] }>(entries: T[]): T[] =>
    entries.map((entry) =>
      entry.highlights.some((bullet) => bullet.id === bulletId)
        ? {
            ...entry,
            highlights: entry.highlights.map((bullet) =>
              bullet.id === bulletId ? { ...bullet, text } : bullet,
            ),
          }
        : entry,
    );
  return {
    ...doc,
    work: replace(doc.work),
    projects: replace(doc.projects),
    volunteer: replace(doc.volunteer),
  };
}

export async function scoreBullets(
  bullets: { id: string; text: string }[],
  jobId: string,
  signal: AbortSignal,
): Promise<Record<string, BulletStrength>> {
  const { scores } = await requestJson<{ scores: Record<string, BulletStrength> }>(
    '/bullets/score',
    { method: 'POST', body: { bullets, job_posting_id: jobId || null }, signal },
  );
  return scores;
}

export async function rewriteBullet(
  content: ResumeDocument,
  bulletId: string,
  jobId: string,
): Promise<BulletRewrites> {
  return requestJson<BulletRewrites>('/bullets/rewrite', {
    method: 'POST',
    body: { content, bullet_id: bulletId, job_posting_id: jobId || null },
  });
}
