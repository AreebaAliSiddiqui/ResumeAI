import { describe, expect, it } from 'vitest';

import {
  createHistory,
  DEFAULT_SECTION_ORDER,
  normalizeSectionOrder,
  pushHistory,
  redoHistory,
  undoHistory,
} from './editor-history';
import type { ResumeDocument } from './resumes-api';

function makeDoc(name: string): ResumeDocument {
  return {
    basics: { name, location: {}, profiles: [] },
    work: [],
    education: [],
    skills: [],
    projects: [],
    certificates: [],
    languages: [],
    volunteer: [],
    meta: { schemaVersion: '1.0.0', locale: 'en', sectionOrder: [...DEFAULT_SECTION_ORDER] },
  };
}

describe('editor-history', () => {
  it('supports undo and redo across edits', () => {
    let state = createHistory(makeDoc('Alice'));
    state = pushHistory(state, makeDoc('Alice B'));
    state = pushHistory(state, makeDoc('Alice Brown'));

    expect(state.present.basics.name).toBe('Alice Brown');
    state = undoHistory(state);
    expect(state.present.basics.name).toBe('Alice B');
    state = undoHistory(state);
    expect(state.present.basics.name).toBe('Alice');

    state = redoHistory(state);
    expect(state.present.basics.name).toBe('Alice B');
  });

  it('normalizes section order with missing or unknown keys', () => {
    expect(normalizeSectionOrder(['skills', 'unknown', 'work']).slice(0, 3)).toEqual([
      'skills',
      'work',
      'basics',
    ]);
  });
});
