import { describe, expect, it } from 'vitest';

import { locateEvidence } from './match-evidence';
import type { ResumeDocument } from './resumes-api';

function resume(...roles: string[][]): ResumeDocument {
  return {
    work: roles.map((texts) => ({ highlights: texts.map((text) => ({ id: text, text })) })),
    projects: [],
    volunteer: [],
  } as unknown as ResumeDocument;
}

describe('locateEvidence', () => {
  const path = 'work.0.highlights.1';

  it('keeps the path when the text is unchanged, apart from formatting', () => {
    const doc = resume(['One', 'Led <b>R&amp;D</b> work']);
    expect(locateEvidence(doc, path, 'Led R&D work')).toEqual({ path, found: true });
  });

  it('follows a bullet that moved', () => {
    const doc = resume(['One'], ['Two', 'Three', 'Wanted']);
    expect(locateEvidence(doc, path, 'Wanted')).toEqual({
      path: 'work.1.highlights.2',
      found: true,
    });
  });

  it('goes to the role when the bullet is gone', () => {
    const doc = resume(['One', 'Other']);
    expect(locateEvidence(doc, path, 'Deleted')).toEqual({ path: 'work.0.position', found: false });
  });

  it('maps a role summary to the role and leaves other paths alone', () => {
    const doc = resume([]);
    expect(locateEvidence(doc, 'work.1.summary', 'x').path).toBe('work.1.position');
    expect(locateEvidence(doc, 'skills.0.keywords', 'x').path).toBe('skills.0.keywords');
  });
});
