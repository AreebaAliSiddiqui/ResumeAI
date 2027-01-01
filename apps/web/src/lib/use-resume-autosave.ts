'use client';

import * as React from 'react';

import { useTranslations } from 'next-intl';
import {
  clearOfflineDraft,
  readOfflineDraft,
  ResumeApiError,
  ResumeConflictError,
  sameResumeContent,
  saveResumeVersion,
  storeOfflineDraft,
  type ResumeConflictPayload,
  type ResumeDocument,
  type ResumeRecord,
} from './resumes-api';

export type SaveStatus = 'saved' | 'saving' | 'offline' | 'error';

export interface ResumeDraft {
  title: string;
  content: ResumeDocument;
  confidence: Record<string, number> | null;
}

const AUTOSAVE_MS = 800;
const RETRY_MS = 2_000;
const MAX_RETRY_MS = 30_000;

function isUnchanged(a: ResumeDraft | null, b: ResumeDraft | null): boolean {
  if (!a || !b) return true;
  return a.title === b.title && a.content === b.content && a.confidence === b.confidence;
}

function isTemporary(err: unknown): boolean {
  if (!(err instanceof ResumeApiError)) return true;
  return err.status >= 500 || err.status === 408 || err.status === 429;
}

export interface ResumeAutosave {
  status: SaveStatus;
  error: string | null;
  conflict: ResumeConflictPayload | null;
  /** Takes the server copy and returns the draft to edit, which may be unsaved local work. */
  load: (server: ResumeRecord) => ResumeDraft;
  hasUnsavedChanges: () => boolean;
  /** Saves now. Resolves to the saved version, or null if something is still unsaved. */
  flush: () => Promise<number | null>;
  keepMine: () => void;
  discardMine: (server: ResumeRecord) => ResumeDraft;
}

/**
 * Saves the draft shortly after each edit. Unsaved work is always kept in local storage too, and is
 * only cleared once the server has exactly what is on screen.
 */
export function useResumeAutosave(
  resumeId: string,
  draft: ResumeDraft | null,
  onSaved: (record: ResumeRecord) => void,
): ResumeAutosave {
  const t = useTranslations('LibUseResumeAutosave');
  const [status, setStatus] = React.useState<SaveStatus>('saved');
  const [error, setError] = React.useState<string | null>(null);
  const [conflict, setConflictState] = React.useState<ResumeConflictPayload | null>(null);

  const draftRef = React.useRef(draft);
  draftRef.current = draft;
  const onSavedRef = React.useRef(onSaved);
  onSavedRef.current = onSaved;
  const savedRef = React.useRef<ResumeDraft | null>(null);
  const versionRef = React.useRef(0);
  const serverTitleRef = React.useRef('');
  const conflictRef = React.useRef<ResumeConflictPayload | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const failuresRef = React.useRef(0);
  const urgentRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  const inFlightRef = React.useRef<Promise<number | null> | null>(null);

  const setConflict = React.useCallback((next: ResumeConflictPayload | null) => {
    conflictRef.current = next;
    setConflictState(next);
  }, []);

  const hasUnsavedChanges = React.useCallback(
    () => !isUnchanged(draftRef.current, savedRef.current),
    [],
  );

  const clearTimer = React.useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const storeDraft = React.useCallback(() => {
    if (!draftRef.current) return;
    storeOfflineDraft(resumeId, {
      ...draftRef.current,
      version: versionRef.current,
      updatedAt: Date.now(),
    });
  }, [resumeId]);

  const accept = React.useCallback(
    (server: ResumeRecord, sent: ResumeDraft) => {
      versionRef.current = server.version;
      serverTitleRef.current = server.title;
      savedRef.current = sent;
      failuresRef.current = 0;
      setError(null);
      // Edits made while the request was running are still unsaved.
      if (hasUnsavedChanges()) storeDraft();
      else clearOfflineDraft(resumeId);
      onSavedRef.current(server);
    },
    [hasUnsavedChanges, resumeId, storeDraft],
  );

  const save = React.useCallback((): Promise<number | null> => {
    clearTimer();
    // The running save picks up newer edits itself once it finishes.
    if (inFlightRef.current) return inFlightRef.current;

    async function run(): Promise<number | null> {
      try {
        while (hasUnsavedChanges()) {
          const sent = draftRef.current;
          if (!sent || conflictRef.current) return null;
          if (!navigator.onLine) {
            setStatus('offline');
            return null;
          }
          setStatus('saving');
          try {
            const updated = await saveResumeVersion(resumeId, {
              version: versionRef.current,
              title: sent.title.trim() || serverTitleRef.current,
              content: sent.content,
              confidence: sent.confidence,
              change_summary: t('savedResumeEdits'),
            });
            accept(updated, sent);
          } catch (err: unknown) {
            if (err instanceof ResumeConflictError) {
              const current = err.conflict.current_resume;
              // The earlier save went through, but its response was lost.
              if (sameResumeContent({ ...sent, title: sent.title || current.title }, current)) {
                accept(current, sent);
                continue;
              }
              setConflict(err.conflict);
              setStatus('error');
              return null;
            }
            const temporary = isTemporary(err);
            setStatus(err instanceof ResumeApiError ? 'error' : 'offline');
            setError(
              err instanceof ResumeApiError
                ? t('messageYourEditsAreKeptOn', {
                    message: err.message,
                    temporary: String(temporary),
                  })
                : null,
            );
            if (temporary && mountedRef.current) {
              const delay = Math.min(MAX_RETRY_MS, RETRY_MS * 2 ** failuresRef.current);
              failuresRef.current += 1;
              clearTimer();
              timerRef.current = setTimeout(() => void save(), delay);
            }
            return null;
          }
          // Still typing: wait for the pause instead of saving a version per request.
          if (timerRef.current && !urgentRef.current) return null;
          clearTimer();
        }
        setStatus('saved');
        return versionRef.current;
      } finally {
        urgentRef.current = false;
        inFlightRef.current = null;
      }
    }

    // Started in a later step, so that `run` cannot finish before it is recorded here.
    inFlightRef.current = Promise.resolve().then(run);
    return inFlightRef.current;
  }, [accept, clearTimer, hasUnsavedChanges, resumeId, setConflict]);

  const flush = React.useCallback((): Promise<number | null> => {
    urgentRef.current = true;
    return save();
  }, [save]);

  React.useEffect(() => {
    if (!draft) return;
    if (!hasUnsavedChanges()) {
      // Also covers undoing back to the saved text, unless an older edit is still being sent.
      if (!inFlightRef.current && !conflictRef.current) {
        clearTimer();
        clearOfflineDraft(resumeId);
        setStatus(navigator.onLine ? 'saved' : 'offline');
      }
      return;
    }
    storeDraft();
    if (conflictRef.current) return;
    if (!navigator.onLine) {
      setStatus('offline');
      return;
    }
    setStatus('saving');
    clearTimer();
    timerRef.current = setTimeout(() => void save(), AUTOSAVE_MS);
  }, [draft, clearTimer, hasUnsavedChanges, resumeId, save, storeDraft]);

  React.useEffect(() => {
    function handleOnline(): void {
      failuresRef.current = 0;
      if (!conflictRef.current) void save();
    }
    function handleOffline(): void {
      setStatus('offline');
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [save]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
      if (hasUnsavedChanges()) void flush();
    };
  }, [clearTimer, flush, hasUnsavedChanges]);

  const adopt = React.useCallback((server: ResumeRecord): ResumeDraft => {
    versionRef.current = server.version;
    serverTitleRef.current = server.title;
    savedRef.current = {
      title: server.title,
      content: server.content,
      confidence: server.confidence,
    };
    return savedRef.current;
  }, []);

  const load = React.useCallback(
    (server: ResumeRecord): ResumeDraft => {
      const saved = adopt(server);
      setError(null);
      setConflict(null);
      const local = readOfflineDraft(resumeId);
      if (!local || sameResumeContent(local, server)) {
        clearOfflineDraft(resumeId);
        return saved;
      }
      if (local.version !== server.version) {
        // Saved elsewhere since these edits were made, so the user has to choose.
        versionRef.current = local.version;
        setConflict({
          detail: t('thisResumeWasChangedElsewhereAnd'),
          current_version: server.version,
          expected_version: local.version,
          current_resume: server,
        });
        setStatus('error');
      }
      return { title: local.title, content: local.content, confidence: local.confidence };
    },
    [adopt, resumeId, setConflict],
  );

  const keepMine = React.useCallback(() => {
    const current = conflictRef.current;
    if (!current) return;
    // From here on "unsaved" means different from that newer server copy.
    adopt(current.current_resume);
    setConflict(null);
    storeDraft();
    void flush();
  }, [adopt, flush, setConflict, storeDraft]);

  const discardMine = React.useCallback(
    (server: ResumeRecord): ResumeDraft => {
      clearTimer();
      clearOfflineDraft(resumeId);
      setConflict(null);
      setError(null);
      setStatus('saved');
      return adopt(server);
    },
    [adopt, clearTimer, resumeId, setConflict],
  );

  return { status, error, conflict, load, hasUnsavedChanges, flush, keepMine, discardMine };
}
