import { describe, expect, it } from 'vitest';

import type { Fact, InterviewQuestion } from './facts-api';
import {
  addFactBullet,
  factsFor,
  groupFacts,
  hasFactBullet,
  listBulletTargets,
  practiceOrder,
  suggestTarget,
} from './gap-coach';
import type { ResumeDocument } from './resumes-api';

const doc = {
  work: [{ id: 'a:b', position: 'Engineer', name: 'Northwind', highlights: [] }],
  projects: [{ id: 'p', name: ' ', highlights: [] }],
  volunteer: [{ id: 'v', position: '', organization: 'Shelter', highlights: [] }],
} as unknown as ResumeDocument;

describe('gap coach', () => {
  it('names every entry that can hold a bullet', () => {
    expect(listBulletTargets(doc)).toEqual([
      { value: 'work:a:b', label: 'Engineer at Northwind' },
      { value: 'projects:p', label: 'Project 1' },
      { value: 'volunteer:v', label: 'Shelter' },
    ]);
  });

  it('adds a bullet with its facts to the chosen entry only', () => {
    const next = addFactBullet(doc, 'work:a:b', 'Ran it', ['f1']);
    expect(next.work[0]?.highlights).toMatchObject([{ text: 'Ran it', factIds: ['f1'] }]);
    expect(next.projects).toBe(doc.projects);
    expect(hasFactBullet(next, 'Ran it', ['f1'])).toBe(true);
    expect(hasFactBullet(next, 'Ran it', ['f2'])).toBe(false);
    expect(hasFactBullet(doc, 'Ran it', ['f1'])).toBe(false);
  });

  it('finds facts whatever the spacing and case of the requirement', () => {
    const facts = [{ requirement: ' Kubernetes  in Production' }, { requirement: null }] as Fact[];
    expect(factsFor(facts, 'kubernetes in production')).toEqual([facts[0]]);
  });

  it('groups facts by requirement, in the order they were given', () => {
    const facts = [
      { id: '3', requirement: 'go' },
      { id: '2', requirement: null },
      { id: '1', requirement: 'Go' },
    ] as Fact[];
    const ids = groupFacts(facts).map(([name, items]) => [name, items.map((item) => item.id)]);
    expect(ids).toEqual([
      ['go', ['1', '3']],
      ['', ['2']],
    ]);
  });

  it('suggests an entry only when the facts name exactly one', () => {
    const facts = (text: string): Fact[] => [{ text }] as Fact[];
    expect(suggestTarget(doc, facts('At the shelter, I ran it'))).toBe('volunteer:v');
    expect(suggestTarget(doc, facts('I ran it'))).toBe('');
    expect(suggestTarget(doc, facts('At Northwind and the Shelter'))).toBe('');
    expect(suggestTarget(doc, facts('In many shelters'))).toBe('');
    expect(suggestTarget({ ...doc, projects: [], volunteer: [] }, facts('I ran it'))).toBe(
      'work:a:b',
    );
  });

  it('starts practice with what is not known yet', () => {
    const questions = [
      { id: '1', rating: 'got_it' },
      { id: '2', rating: null },
      { id: '3', rating: 'almost' },
      { id: '4', rating: 'again' },
    ] as InterviewQuestion[];
    expect(practiceOrder(questions).map((item) => item.id)).toEqual(['2', '4', '3', '1']);
  });
});
