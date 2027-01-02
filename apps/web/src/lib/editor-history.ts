import { translate } from '@/i18n/translate';
import type { ResumeDocument } from './resumes-api';

export const DEFAULT_SECTION_ORDER = [
  'basics',
  'work',
  'education',
  'skills',
  'projects',
  'certificates',
  'languages',
  'volunteer',
] as const;

export type SectionKey = (typeof DEFAULT_SECTION_ORDER)[number];

export const SECTION_LABELS: Record<SectionKey, string> = {
  get basics() {
    return translate('LibEditorHistory.basicsSummary');
  },
  get work() {
    return translate('LibEditorHistory.experience');
  },
  get education() {
    return translate('LibEditorHistory.education');
  },
  get skills() {
    return translate('LibEditorHistory.skills');
  },
  get projects() {
    return translate('LibEditorHistory.projects');
  },
  get certificates() {
    return translate('LibEditorHistory.certifications');
  },
  get languages() {
    return translate('LibEditorHistory.languages');
  },
  get volunteer() {
    return translate('LibEditorHistory.volunteering');
  },
};

export function normalizeSectionOrder(order: string[] | undefined): SectionKey[] {
  const known = new Set<string>(DEFAULT_SECTION_ORDER);
  const unique: SectionKey[] = [];
  for (const key of order ?? []) {
    if (known.has(key) && !unique.includes(key as SectionKey)) {
      unique.push(key as SectionKey);
    }
  }
  for (const key of DEFAULT_SECTION_ORDER) {
    if (!unique.includes(key)) unique.push(key);
  }
  return unique;
}

/** Import scores are keyed by position, so they have to be undone together with the content. */
export interface EditorSnapshot {
  content: ResumeDocument;
  confidence: Record<string, number> | null;
}

export interface HistoryState {
  past: EditorSnapshot[];
  present: EditorSnapshot;
  future: EditorSnapshot[];
}

const MAX_HISTORY = 50;

export function createHistory(initial: EditorSnapshot): HistoryState {
  return { past: [], present: initial, future: [] };
}

export function pushHistory(state: HistoryState, next: EditorSnapshot): HistoryState {
  if (JSON.stringify(state.present) === JSON.stringify(next)) return state;
  const past = [...state.past, state.present].slice(-MAX_HISTORY);
  return { past, present: next, future: [] };
}

export function undoHistory(state: HistoryState): HistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  if (!previous) return state;
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, MAX_HISTORY),
  };
}

export function redoHistory(state: HistoryState): HistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  if (!next) return state;
  return {
    past: [...state.past, state.present].slice(-MAX_HISTORY),
    present: next,
    future: state.future.slice(1),
  };
}
