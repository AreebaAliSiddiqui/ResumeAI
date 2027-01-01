import { translate } from '@/i18n/translate';
import type { Fact, InterviewQuestion } from './facts-api';
import { createStableId, type BulletItem, type ResumeDocument } from './resumes-api';

/** Asked for every missing requirement. The wording is stored with the fact, and finds it again. */
export const COACH_QUESTIONS = [
  {
    get question() {
      return translate('LibGapCoach.whereHaveYouDoneSomethingLike');
    },
    get hint() {
      return translate('LibGapCoach.aJobProjectCourseOrVolunteering');
    },
  },
  {
    get question() {
      return translate('LibGapCoach.whatDidYouDoYourself');
    },
    get hint() {
      return translate('LibGapCoach.nameTheToolsYouUsedAnd');
    },
  },
  {
    get question() {
      return translate('LibGapCoach.whatCameOfIt');
    },
    get hint() {
      return translate('LibGapCoach.addARealNumberIfYou');
    },
  },
] as const;

function normalise(text: string | null): string {
  return (text ?? '').toLowerCase().split(/\s+/).filter(Boolean).join(' ');
}

/** The facts about a requirement, also when they were collected for another job. */
export function factsFor(facts: Fact[], requirement: string): Fact[] {
  return facts.filter((fact) => normalise(fact.requirement) === normalise(requirement));
}

/** By requirement, with the newest group first and the facts of a group in the order they came. */
export function groupFacts(facts: Fact[]): [string, Fact[]][] {
  const groups = new Map<string, [string, Fact[]]>();
  for (const fact of facts) {
    const key = normalise(fact.requirement);
    const group = groups.get(key) ?? [fact.requirement ?? '', []];
    group[1].unshift(fact);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export type BulletSection = 'work' | 'projects' | 'volunteer';

export interface BulletTarget {
  /** The section and the entry, as the value of a select. */
  value: string;
  label: string;
}

export function listBulletTargets(doc: ResumeDocument): BulletTarget[] {
  const name = (parts: (string | null | undefined)[], fallback: string): string =>
    parts.filter((part) => part?.trim()).join(' at ') || fallback;
  return [
    ...doc.work.map((entry, i) => ({
      value: `work:${entry.id}`,
      label: name([entry.position, entry.name], translate('LibGapCoach.roleI', { i: i + 1 })),
    })),
    ...doc.projects.map((entry, i) => ({
      value: `projects:${entry.id}`,
      label: name([entry.name], translate('LibGapCoach.projectI', { i: i + 1 })),
    })),
    ...doc.volunteer.map((entry, i) => ({
      value: `volunteer:${entry.id}`,
      label: name(
        [entry.position, entry.organization],
        translate('LibGapCoach.volunteerI', { i: i + 1 }),
      ),
    })),
  ];
}

/**
 * The entry that the facts are about, or an empty string when that is not clear. A bullet under
 * the wrong employer would be untrue, so the user has to choose then.
 */
export function suggestTarget(doc: ResumeDocument, facts: Fact[]): string {
  const targets = listBulletTargets(doc);
  if (targets.length === 1) return targets[0]?.value ?? '';
  const words = (text: string): string =>
    ` ${text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .join(' ')} `;
  const told = words(facts.map((fact) => fact.text).join(' . '));
  const names = [
    ...doc.work.map((entry) => entry.name),
    ...doc.projects.map((entry) => entry.name),
    ...doc.volunteer.map((entry) => entry.organization),
  ];
  const named = targets.filter((_, i) => {
    const name = words(names[i] ?? '');
    return name.trim() !== '' && told.includes(name);
  });
  return named.length === 1 ? (named[0]?.value ?? '') : '';
}

/** Adds a bullet that remembers the facts it was written from. */
export function addFactBullet(
  doc: ResumeDocument,
  target: string,
  text: string,
  factIds: string[],
): ResumeDocument {
  const [section, entryId] = target.split(/:(.*)/s) as [BulletSection, string];
  const bullet: BulletItem = { id: createStableId(), text, factIds };
  const add = <T extends { id: string; highlights: BulletItem[] }>(entries: T[]): T[] =>
    entries.map((entry) =>
      entry.id === entryId ? { ...entry, highlights: [...entry.highlights, bullet] } : entry,
    );
  switch (section) {
    case 'work':
      return { ...doc, work: add(doc.work) };
    case 'projects':
      return { ...doc, projects: add(doc.projects) };
    case 'volunteer':
      return { ...doc, volunteer: add(doc.volunteer) };
  }
}

/** Whether the resume has this bullet, so that Undo makes it available again. */
export function hasFactBullet(doc: ResumeDocument, text: string, factIds: string[]): boolean {
  return [...doc.work, ...doc.projects, ...doc.volunteer].some((entry) =>
    entry.highlights.some(
      (bullet) => bullet.text === text && factIds.every((id) => bullet.factIds?.includes(id)),
    ),
  );
}

const PRACTICE_ORDER = { again: 0, almost: 1, got_it: 2 };

/** What went worst comes first. New questions count as not known yet. */
export function practiceOrder(questions: InterviewQuestion[]): InterviewQuestion[] {
  const rank = (item: InterviewQuestion): number => PRACTICE_ORDER[item.rating ?? 'again'];
  return [...questions].sort((a, b) => rank(a) - rank(b));
}
