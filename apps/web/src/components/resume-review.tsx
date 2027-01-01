'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Gauge,
  HelpCircle,
  Palette,
  Plus,
  Radar,
  Redo2,
  RefreshCw,
  Save,
  Undo2,
  WifiOff,
} from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from '@resumeai/ui';

import type { MatchEvidenceItem } from '@/lib/jobs-api';
import {
  BulletStrengthContext,
  BulletStrengthPanel,
  useBulletRewrites,
} from '@/components/bullet-strength';
import { MatchRadarPanel } from '@/components/match-radar';
import { PrivacyShield } from '@/components/privacy-shield';
import { locateEvidence } from '@/lib/match-evidence';
import { ResumePageFrame } from '@/components/resume-page-frame';
import {
  KeywordsInput,
  SectionBody,
  SortableSectionCard,
} from '@/components/resume-editor-sections';
import type { PrivacyReport } from '@/lib/ai';
import {
  SECTION_LABELS,
  createHistory,
  normalizeSectionOrder,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
  type SectionKey,
} from '@/lib/editor-history';
import {
  clearImportWarnings,
  createStableId,
  getResume,
  isLowConfidence,
  listTemplates,
  previewResume,
  readImportPrivacy,
  readImportWarnings,
  ResumeApiError,
  type ResumeDocument,
  type ResumePreview,
  type ResumeRecord,
  type ResumeTemplate,
} from '@/lib/resumes-api';
import { replaceBulletText } from '@/lib/bullets';
import { useBulletScores } from '@/lib/use-bullet-scores';
import { useResumeAutosave, type ResumeDraft } from '@/lib/use-resume-autosave';

export { KeywordsInput };

interface ResumeReviewProps {
  resumeId: string;
  /** Opens Match Radar with this job. */
  initialJobId?: string;
}

const PREVIEW_MS = 250;
type RightPane = 'preview' | 'radar' | 'strength';

export function ResumeReview({
  resumeId,
  initialJobId = '',
}: ResumeReviewProps): React.ReactElement {
  const translate = useTranslations('ResumeReview');
  const router = useRouter();
  const [record, setRecord] = React.useState<ResumeRecord | null>(null);
  const [templates, setTemplates] = React.useState<ResumeTemplate[]>([]);
  const [title, setTitle] = React.useState('');
  const [history, setHistory] = React.useState<HistoryState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [showSource, setShowSource] = React.useState(false);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const [privacy, setPrivacy] = React.useState<PrivacyReport | null>(null);
  const [preview, setPreview] = React.useState<ResumePreview | null>(null);
  const [splitPct, setSplitPct] = React.useState(54);
  const [mobilePane, setMobilePane] = React.useState<'edit' | RightPane>(
    initialJobId ? 'radar' : 'edit',
  );
  const [rightPane, setRightPane] = React.useState<RightPane>(initialJobId ? 'radar' : 'preview');
  const [evidenceNotice, setEvidenceNotice] = React.useState<string | null>(null);
  // Shared by Match Radar and Bullet Strength. Empty until a job is chosen.
  const [jobId, setJobId] = React.useState(initialJobId);
  const [selectedBulletId, setSelectedBulletId] = React.useState<string | null>(null);
  const [highlightedPath, setHighlightedPath] = React.useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);

  const splitContainerRef = React.useRef<HTMLDivElement>(null);
  const highlightTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const doc = history?.present.content ?? null;
  const confidence = history?.present.confidence ?? null;

  const draft = React.useMemo(
    () => (doc ? { title, content: doc, confidence } : null),
    [title, doc, confidence],
  );
  const {
    status: saveStatus,
    error,
    conflict,
    load,
    hasUnsavedChanges,
    flush,
    keepMine,
    discardMine,
  } = useResumeAutosave(resumeId, draft, setRecord);

  const forgetJob = React.useCallback(() => {
    setJobId('');
  }, []);
  const bulletScores = useBulletScores(doc, jobId, forgetJob);
  const bulletRewrites = useBulletRewrites();
  const bulletStrength = React.useMemo(
    () => ({
      scores: bulletScores,
      selectedId: rightPane === 'strength' ? selectedBulletId : null,
      select: (id: string) => {
        setSelectedBulletId(id);
        setRightPane('strength');
        setMobilePane('strength');
      },
    }),
    [bulletScores, rightPane, selectedBulletId],
  );

  const showDraft = React.useCallback((next: ResumeDraft) => {
    setTitle(next.title);
    setHistory(createHistory({ content: next.content, confidence: next.confidence }));
  }, []);

  React.useEffect(() => {
    setWarnings(readImportWarnings(resumeId));
    setPrivacy(readImportPrivacy(resumeId));
  }, [resumeId]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([getResume(resumeId), listTemplates()])
      .then(([res, tplList]) => {
        if (!active) return;
        setTemplates(tplList);
        setRecord(res);
        showDraft(load(res));
        setShowSource(Boolean(res.source_text) && res.version === 1);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof ResumeApiError ? err.message : translate('unableToLoadResume'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [resumeId, load, showDraft]);

  const activeTemplateSlug = React.useMemo(() => {
    const matched = templates.find((t) => t.id === record?.template_id);
    return matched?.slug ?? templates.find((t) => t.is_default)?.slug ?? 'clean-classic';
  }, [templates, record?.template_id]);

  // Live preview (debounced)
  React.useEffect(() => {
    if (!doc) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewResume(doc, [activeTemplateSlug], controller.signal)
        .then((next) => {
          setPreview(next);
        })
        .catch(() => {
          // Preview failures should not block editing or offline work.
        });
    }, PREVIEW_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [doc, activeTemplateSlug]);

  const saveNow = React.useCallback(async (): Promise<void> => {
    setSavedNotice(null);
    const version = await flush();
    if (version !== null) setSavedNotice(translate('savedVersionVersion', { version }));
  }, [flush]);

  const saveBeforeMatch = React.useCallback(async (): Promise<boolean> => {
    await flush();
    return !hasUnsavedChanges();
  }, [flush, hasUnsavedChanges]);

  const updateDoc = React.useCallback(
    (content: ResumeDocument, scores?: Record<string, number> | null) => {
      setSavedNotice(null);
      setHistory((prev) =>
        prev
          ? pushHistory(prev, {
              content,
              confidence: scores === undefined ? prev.present.confidence : scores,
            })
          : prev,
      );
    },
    [],
  );

  const handleUndo = React.useCallback(() => {
    setHistory((prev) => prev && undoHistory(prev));
  }, []);

  const handleRedo = React.useCallback(() => {
    setHistory((prev) => prev && redoHistory(prev));
  }, []);

  const jumpToEvidence = React.useCallback(
    ({ field_path: evidencePath, snippet }: MatchEvidenceItem): void => {
      if (!doc) return;
      const { path: fieldPath, found } = locateEvidence(doc, evidencePath, snippet);
      const sectionKey = fieldPath.split('.')[0] as SectionKey;
      const isHidden = (doc.meta.hiddenSections ?? []).includes(sectionKey);
      setMobilePane('edit');

      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
      setHighlightedPath(fieldPath);
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedPath(null);
      }, 2400);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const target =
            document.querySelector<HTMLElement>(`[data-editor-path="${CSS.escape(fieldPath)}"]`) ??
            document.querySelector<HTMLElement>(`[data-section-key="${CSS.escape(sectionKey)}"]`);
          if (!target) return;
          // Not smooth, as globals.css asks: moving the focus stops the scrolling, and leaves the line off-screen.
          target.scrollIntoView({ block: 'center', behavior: 'instant' });
          const focusable = target.matches('input, textarea, [contenteditable="true"]')
            ? target
            : target.querySelector<HTMLElement>('input, textarea, [contenteditable="true"]');
          focusable?.focus({ preventScroll: true });
        });
      });

      setEvidenceNotice(
        isHidden
          ? translate('thisSectionIsHiddenOnYour')
          : found
            ? null
            : translate('thisLineHasChangedSinceThe'),
      );
    },
    [doc],
  );

  React.useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  // Global keyboard shortcuts (Undo/Redo, Save, Help)
  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if (e.key === '?' && !inInput) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveNow();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inInput) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !inInput) {
        e.preventDefault();
        handleRedo();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [saveNow, handleUndo, handleRedo]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleResizeStart(e: React.PointerEvent<HTMLDivElement>): void {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    function onMove(ev: PointerEvent): void {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.min(75, Math.max(30, Math.round(pct))));
    }
    function onUp(): void {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function handleReloadLatest(): void {
    if (!conflict) return;
    const latest = conflict.current_resume;
    setRecord(latest);
    showDraft(discardMine(latest));
    setSavedNotice(translate('reloadedLatestServerCopyVVersion', { version: latest.version }));
  }

  function handleOpenDesign(e: React.MouseEvent): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !hasUnsavedChanges()) return;
    // The design page loads the saved resume, so the edits have to reach the server first.
    e.preventDefault();
    void flush().then((version) => {
      if (version !== null) router.push(`/app/resumes/${resumeId}/design`);
    });
  }

  if (loading) {
    return (
      <p className="py-12 text-center text-sm text-[var(--color-text-secondary)]">
        {translate('loadingResumeEditor')}
      </p>
    );
  }

  if (loadError) {
    return (
      <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <p className="text-sm text-[var(--color-danger)]">{loadError}</p>
        <Link href="/app/resumes" className="text-sm font-medium text-[var(--color-primary)]">
          {translate('backToResumes')}
        </Link>
      </section>
    );
  }

  if (!doc || !record) return <></>;

  const lowCount = confidence
    ? Object.keys(confidence).filter((k) => isLowConfidence(confidence, k)).length
    : 0;
  const sectionOrder = normalizeSectionOrder(doc.meta.sectionOrder);
  const hiddenSet = new Set(doc.meta.hiddenSections ?? []);

  function toggleHiddenSection(key: SectionKey): void {
    if (!doc) return;
    const nextHidden = hiddenSet.has(key)
      ? (doc.meta.hiddenSections ?? []).filter((k) => k !== key)
      : [...(doc.meta.hiddenSections ?? []), key];
    updateDoc({ ...doc, meta: { ...doc.meta, hiddenSections: nextHidden } });
  }

  function handleSectionDragEnd(event: DragEndEvent): void {
    if (!doc) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sectionOrder.indexOf(active.id as SectionKey);
    const newIndex = sectionOrder.indexOf(over.id as SectionKey);
    if (oldIndex !== -1 && newIndex !== -1) {
      updateDoc({
        ...doc,
        meta: { ...doc.meta, sectionOrder: arrayMove(sectionOrder, oldIndex, newIndex) },
      });
    }
  }

  function sectionAddAction(key: SectionKey): React.ReactNode {
    if (!doc) return null;
    switch (key) {
      case 'work':
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              updateDoc({
                ...doc,
                work: [
                  ...doc.work,
                  { id: createStableId(), name: '', position: '', highlights: [] },
                ],
              });
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {translate('addRole')}
          </Button>
        );
      case 'education':
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              updateDoc({
                ...doc,
                education: [
                  ...doc.education,
                  { id: createStableId(), institution: '', courses: [] },
                ],
              });
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {translate('addEducation')}
          </Button>
        );
      case 'skills':
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              updateDoc({
                ...doc,
                skills: [
                  ...doc.skills,
                  { id: createStableId(), name: translate('skills'), keywords: [] },
                ],
              });
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {translate('addGroup')}
          </Button>
        );
      case 'projects':
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              updateDoc({
                ...doc,
                projects: [
                  ...doc.projects,
                  { id: createStableId(), name: '', highlights: [], keywords: [] },
                ],
              });
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {translate('addProject')}
          </Button>
        );
      case 'certificates':
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              updateDoc({
                ...doc,
                certificates: [...doc.certificates, { id: createStableId(), name: '' }],
              });
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {translate('addCertificate')}
          </Button>
        );
      case 'languages':
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              updateDoc({
                ...doc,
                languages: [...doc.languages, { id: createStableId(), language: '' }],
              });
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {translate('addLanguage')}
          </Button>
        );
      case 'volunteer':
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              updateDoc({
                ...doc,
                volunteer: [
                  ...doc.volunteer,
                  { id: createStableId(), organization: '', position: '', highlights: [] },
                ],
              });
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {translate('addVolunteer')}
          </Button>
        );
      default:
        return null;
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="sr-only">{translate('editResume')}</h1>
      {/* Top Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
        <div className="min-w-[min(100%,16rem)] flex-1 space-y-1">
          <Link
            href="/app/resumes"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {translate('backToResumes2')}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={translate('resumeTitle')}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
              }}
              onBlur={() => {
                // An empty title is never saved, so show the one that is kept.
                if (!title.trim()) setTitle(record.title);
              }}
              className="max-w-xs text-base font-semibold"
            />
            <Badge variant="outline">v{record.version}</Badge>
            <span
              role="status"
              data-testid="autosave-status"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--color-surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-secondary)]"
            >
              {saveStatus === 'saved' ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-success)]" />
                  {translate('saved')}
                </>
              ) : saveStatus === 'saving' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  {translate('saving')}
                </>
              ) : saveStatus === 'offline' ? (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-[var(--color-gold)]" />
                  {translate('offlineQueuedLocally')}
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-[var(--color-danger)]" />
                  {translate('saveError')}
                </>
              )}
            </span>
            {lowCount > 0 ? (
              <Badge
                variant="outline"
                className="border-[var(--color-gold)] text-[var(--color-text)]"
              >
                {translate('lowcountLowcountToReview', { lowCount })}
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={translate('undo')}
            disabled={!history || history.past.length === 0}
            onClick={handleUndo}
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            {translate('undo')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={translate('redo')}
            disabled={!history || history.future.length === 0}
            onClick={handleRedo}
          >
            <Redo2 className="h-4 w-4" aria-hidden="true" />
            {translate('redo')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={translate('keyboardShortcuts')}
            onClick={() => {
              setShortcutsOpen(true);
            }}
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </Button>
          {record.source_text ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setShowSource((prev) => !prev);
                setRightPane('preview');
                setMobilePane('preview');
              }}
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              {showSource ? translate('showPreview') : translate('showSource')}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant={rightPane === 'radar' ? 'primary' : 'outline'}
            aria-pressed={rightPane === 'radar'}
            // Small screens have the tabs below.
            className="hidden lg:inline-flex"
            onClick={() => {
              const next = rightPane === 'radar' ? 'preview' : 'radar';
              setRightPane(next);
              setMobilePane(next === 'radar' ? 'radar' : 'preview');
            }}
          >
            <Radar className="h-4 w-4" aria-hidden="true" />
            {translate('matchRadar')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={rightPane === 'strength' ? 'primary' : 'outline'}
            aria-pressed={rightPane === 'strength'}
            className="hidden lg:inline-flex"
            onClick={() => {
              const next = rightPane === 'strength' ? 'preview' : 'strength';
              setRightPane(next);
              setMobilePane(next);
              setSelectedBulletId(null);
            }}
          >
            <Gauge className="h-4 w-4" aria-hidden="true" />
            {translate('bulletStrength')}
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href={`/app/resumes/${resumeId}/design`} onClick={handleOpenDesign}>
              <Palette className="h-4 w-4" aria-hidden="true" />
              {translate('designExport')}
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => {
              void saveNow();
            }}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {translate('save')}
          </Button>
        </div>
      </div>

      {/* Mobile Edit / Preview / Match Radar / Bullet Strength toggle */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:hidden">
        <Button
          type="button"
          size="sm"
          variant={mobilePane === 'edit' ? 'primary' : 'outline'}
          className="min-w-0 flex-1 px-2"
          onClick={() => {
            setMobilePane('edit');
          }}
        >
          {translate('editOutline')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={mobilePane === 'preview' ? 'primary' : 'outline'}
          className="min-w-0 flex-1 px-2"
          onClick={() => {
            setRightPane('preview');
            setMobilePane('preview');
          }}
        >
          {showSource ? translate('originalSource') : translate('livePreview')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={mobilePane === 'radar' ? 'primary' : 'outline'}
          className="min-w-0 flex-1 px-2"
          onClick={() => {
            setRightPane('radar');
            setMobilePane('radar');
          }}
        >
          {translate('matchRadar')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={mobilePane === 'strength' ? 'primary' : 'outline'}
          className="min-w-0 flex-1 px-2"
          onClick={() => {
            setRightPane('strength');
            setMobilePane('strength');
            setSelectedBulletId(null);
          }}
        >
          {translate('bulletStrength')}
        </Button>
      </div>

      {conflict ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--color-gold)] bg-[var(--color-gold)]/15 p-4 text-sm text-[var(--color-text)]"
        >
          <p className="font-semibold">{translate('versionConflictDetected')}</p>
          <p className="mt-1">{conflict.detail}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="primary" onClick={keepMine}>
              {translate('keepMyVersion')}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={handleReloadLatest}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {translate('reloadLatestServerVersionVCurrentversion', {
                currentVersion: conflict.current_version,
              })}
            </Button>
          </div>
        </div>
      ) : null}

      {privacy ? (
        <PrivacyShield
          redactions={privacy.redactions}
          loadReport={() => Promise.resolve(privacy)}
        />
      ) : null}

      {warnings.length > 0 ? (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-gold)] bg-[var(--color-gold)]/15 px-4 py-3 text-sm text-[var(--color-text)]"
        >
          <div className="space-y-1">
            {warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
          <button
            type="button"
            className="shrink-0 font-medium underline"
            onClick={() => {
              clearImportWarnings(resumeId);
              setWarnings([]);
            }}
          >
            {translate('dismiss')}
          </button>
        </div>
      ) : null}

      {savedNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-success)] bg-[var(--color-success-soft)] px-4 py-2.5 text-sm text-[var(--color-success)]"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {savedNotice}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-4 py-2.5 text-sm text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}

      <BulletStrengthContext.Provider value={bulletStrength}>
        {/* Resizable Split-View Workspace */}
        <div
          ref={splitContainerRef}
          className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-0"
        >
          {/* Left Outline Pane */}
          <div
            className={`space-y-4 ${mobilePane !== 'edit' ? 'hidden lg:block' : 'block'} lg:pr-3`}
            style={{ width: undefined, flexBasis: `${String(splitPct)}%` }}
          >
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleSectionDragEnd}
              accessibility={{
                announcements: {
                  onDragStart: ({ active }) =>
                    translate('pickedUpValueSection', {
                      value: SECTION_LABELS[active.id as SectionKey],
                    }),
                  onDragOver: ({ active, over }) => {
                    if (!over) return '';
                    const pos = sectionOrder.indexOf(over.id as SectionKey) + 1;
                    return translate('valueMovedToPositionPos', {
                      value: SECTION_LABELS[active.id as SectionKey],
                      pos,
                    });
                  },
                  onDragEnd: ({ active, over }) => {
                    if (!over) return translate('sectionReorderCancelled');
                    const pos = sectionOrder.indexOf(over.id as SectionKey) + 1;
                    return translate('droppedValueAtPositionPos', {
                      value: SECTION_LABELS[active.id as SectionKey],
                      pos,
                    });
                  },
                  onDragCancel: () => translate('sectionReorderCancelled'),
                },
              }}
            >
              <SortableContext items={sectionOrder} strategy={verticalListSortingStrategy}>
                <div className="space-y-4">
                  {sectionOrder.map((key) => (
                    <SortableSectionCard
                      key={key}
                      sectionKey={key}
                      hidden={hiddenSet.has(key)}
                      onToggleHidden={() => {
                        toggleHiddenSection(key);
                      }}
                      action={sectionAddAction(key)}
                    >
                      <SectionBody
                        sectionKey={key}
                        doc={doc}
                        confidence={confidence}
                        highlightedPath={highlightedPath}
                        onChangeDoc={updateDoc}
                      />
                    </SortableSectionCard>
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </div>

          {/* Resizable Split Divider */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={translate('resizeEditorAndPreviewPanes')}
            aria-valuenow={splitPct}
            aria-valuemin={30}
            aria-valuemax={75}
            tabIndex={0}
            onPointerDown={handleResizeStart}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(30, p - 2));
              if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(75, p + 2));
            }}
            className="hidden w-2 shrink-0 cursor-col-resize self-stretch rounded bg-transparent transition-colors hover:bg-[var(--color-primary)]/25 focus-visible:bg-[var(--color-focus-ring)] focus-visible:outline-none lg:block"
          />

          {/* Right Live Preview / Match Radar / Bullet Strength Pane */}
          <div
            className={`min-w-0 flex-1 lg:sticky lg:top-20 lg:pl-3 ${
              mobilePane === 'edit' ? 'hidden lg:block' : 'block'
            }`}
          >
            {rightPane === 'radar' ? (
              <MatchRadarPanel
                resumeId={resumeId}
                currentResumeVersion={record.version}
                hasUnsavedEdits={saveStatus !== 'saved'}
                selectedJobId={jobId}
                onSelectJob={setJobId}
                onBeforeRun={saveBeforeMatch}
                onJumpToEvidence={jumpToEvidence}
                doc={doc}
                onChangeDoc={updateDoc}
              />
            ) : rightPane === 'strength' ? (
              <BulletStrengthPanel
                doc={doc}
                jobId={jobId}
                onSelectJob={setJobId}
                rewrites={bulletRewrites}
                onSelect={setSelectedBulletId}
                onApply={(bulletId, text) => {
                  updateDoc(replaceBulletText(doc, bulletId, text));
                }}
              />
            ) : showSource && record.source_text ? (
              <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
                <h2 className="mb-2 text-sm font-semibold text-[var(--color-text)]">
                  {translate('originalSourceTextSourcetype', {
                    sourceType: record.source_type ?? translate('text'),
                  })}
                </h2>
                <pre
                  tabIndex={0}
                  className="max-h-[75vh] overflow-auto whitespace-pre-wrap rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] p-3 font-mono text-xs text-[var(--color-text)]"
                >
                  {record.source_text}
                </pre>
              </section>
            ) : (
              <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white shadow-[var(--shadow-md)]">
                {preview?.pages[activeTemplateSlug] ? (
                  <ResumePageFrame
                    title={translate('liveResumePreview')}
                    html={preview.pages[activeTemplateSlug] ?? ''}
                    geometry={preview}
                  />
                ) : (
                  <p className="py-24 text-center text-sm text-[var(--color-text-secondary)]">
                    {translate('renderingPreview')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </BulletStrengthContext.Provider>

      {/* Outside the panel, which is hidden on small screens while the editor shows. */}
      {evidenceNotice ? (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-gold)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-text)] shadow-[var(--shadow-lg)]"
        >
          {evidenceNotice}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setEvidenceNotice(null);
            }}
          >
            {translate('dismiss')}
          </Button>
        </div>
      ) : null}

      {/* Keyboard Shortcuts Help Dialog */}
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{translate('keyboardShortcuts2')}</DialogTitle>
            <DialogDescription>{translate('navigateReorderAndEditYourResume')}</DialogDescription>
          </DialogHeader>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="font-medium">{translate('saveNow')}</dt>
              <dd className="font-mono text-xs text-[var(--color-text-secondary)]">
                {translate('ctrlCmdS')}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">{translate('undoRedo')}</dt>
              <dd className="font-mono text-xs text-[var(--color-text-secondary)]">
                {translate('ctrlCmdZCtrlCmdShift')}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">{translate('boldItalicInBullets')}</dt>
              <dd className="font-mono text-xs text-[var(--color-text-secondary)]">
                {translate('ctrlCmdBCtrlCmdI')}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">{translate('reorderSectionOrBullet')}</dt>
              <dd className="font-mono text-xs text-[var(--color-text-secondary)]">
                {translate('spaceEnterOnHandleThen')}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">{translate('resizeSplitPane')}</dt>
              <dd className="font-mono text-xs text-[var(--color-text-secondary)]">
                {translate('onDivider')}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">{translate('toggleThisHelpDialog')}</dt>
              <dd className="font-mono text-xs text-[var(--color-text-secondary)]">?</dd>
            </div>
          </dl>
        </DialogContent>
      </Dialog>
    </div>
  );
}
