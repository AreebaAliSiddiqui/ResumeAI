import { describe, expect, it } from 'vitest';

import { listBullets, replaceBulletText } from './bullets';
import type { ResumeDocument } from './resumes-api';

const doc = {
  work: [{ highlights: [] }, { highlights: [{ id: 'a', text: 'One', confidence: 0.4 }] }],
  projects: [{ highlights: [{ id: 'b', text: 'Two' }] }],
  volunteer: [{ highlights: [{ id: 'c', text: 'Three' }] }],
} as unknown as ResumeDocument;

describe('bullets', () => {
  it('names each bullet like the editor does', () => {
    expect(listBullets(doc).map(({ id, label }) => [id, label])).toEqual([
      ['a', 'Role 2 bullet 1'],
      ['b', 'Project 1 bullet 1'],
      ['c', 'Volunteer 1 bullet 1'],
    ]);
  });

  it('replaces only the text of the chosen bullet', () => {
    const next = replaceBulletText(doc, 'a', 'New');
    expect(next.work[1]?.highlights).toEqual([{ id: 'a', text: 'New', confidence: 0.4 }]);
    expect(next.work[0]).toBe(doc.work[0]);
    expect(next.projects).toEqual(doc.projects);
    expect(listBullets(doc)[0]?.text).toBe('One');
  });
});
