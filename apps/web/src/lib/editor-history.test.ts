import { describe, expect, it } from 'vitest';

import {
  createHistory,
  DEFAULT_SECTION_ORDER,
  type EditorSnapshot,
  normalizeSectionOrder,
  pushHistory,
  redoHistory,
  undoHistory,
} from './editor-history';

function makeDoc(name: string, confidence: Record<string, number> | null = null): EditorSnapshot {
  const content = {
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
  return { content, confidence };
}

describe('editor-history', () => {
  it('supports undo and redo across edits', () => {
    let state = createHistory(makeDoc('Alice'));
    state = pushHistory(state, makeDoc('Alice B'));
    state = pushHistory(state, makeDoc('Alice Brown'));

    expect(state.present.content.basics.name).toBe('Alice Brown');
    state = undoHistory(state);
    expect(state.present.content.basics.name).toBe('Alice B');
    state = undoHistory(state);
    expect(state.present.content.basics.name).toBe('Alice');

    state = redoHistory(state);
    expect(state.present.content.basics.name).toBe('Alice B');
  });

  it('restores the import scores together with the content', () => {
    let state = createHistory(makeDoc('Alice', { 'work.0.name': 0.4 }));
    state = pushHistory(state, makeDoc('Alice', {}));
    expect(undoHistory(state).present.confidence).toEqual({ 'work.0.name': 0.4 });
  });

  it('normalizes section order with missing or unknown keys', () => {
    expect(normalizeSectionOrder(['skills', 'unknown', 'work']).slice(0, 3)).toEqual([
      'skills',
      'work',
      'basics',
    ]);
  });
});
