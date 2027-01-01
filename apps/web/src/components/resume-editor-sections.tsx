'use client';

import * as React from 'react';
import Link from 'next/link';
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
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  BookOpenCheck,
  AlertTriangle,
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';

import { Button, Input } from '@resumeai/ui';

import { BulletStrengthPill } from '@/components/bullet-strength';
import { RichTextInline } from '@/components/rich-text-inline';
import { bulletLabel } from '@/lib/bullets';
import { SECTION_LABELS, type SectionKey } from '@/lib/editor-history';
import { useLanguageOptions } from '@/lib/languages';
import {
  createStableId,
  isLowConfidence,
  moveConfidenceEntry,
  parseKeywords,
  removeConfidenceEntry,
  type BulletItem,
  type ResumeDocument,
} from '@/lib/resumes-api';

/** Keeps the typed text as is, so commas and spaces survive until the next keyword is typed. */
export function KeywordsInput({
  keywords,
  onChange,
}: {
  keywords: string[];
  onChange: (keywords: string[]) => void;
}): React.ReactElement {
  const t = useTranslations('ResumeEditorSections');
  const [text, setText] = React.useState(keywords.join(', '));
  const current = keywords.join(',');
  // Follow changes made elsewhere, such as reloading the server copy or undo/redo.
  if (parseKeywords(text).join(',') !== current) setText(keywords.join(', '));
  return (
    <Input
      aria-label={t('skillsInThisGroup')}
      placeholder={t('commaSeparatedSkills')}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseKeywords(e.target.value));
      }}
    />
  );
}

export function ConfidenceBadge({
  confidence,
  fieldPath,
}: {
  confidence: Record<string, number> | null;
  fieldPath: string;
}): React.ReactElement | null {
  const t = useTranslations('ResumeEditorSections');
  if (!confidence || typeof confidence[fieldPath] !== 'number') return null;
  const score = confidence[fieldPath];
  const pct = Math.round(score * 100);
  if (isLowConfidence(confidence, fieldPath)) {
    return (
      <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[var(--color-gold)]/15 px-2 py-0.5 text-[11px] font-medium text-[var(--color-text)]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        {t('reviewPct', { pct })}
      </span>
    );
  }
  return (
    <span className="ml-2 inline-flex items-center rounded-full bg-[var(--color-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-success)]">
      {pct}%
    </span>
  );
}

type Confidence = Record<string, number> | null;

function SortableBullet({
  bullet,
  label,
  editorPath,
  highlighted,
  lowConfidence,
  onChange,
  onRemove,
}: {
  bullet: BulletItem;
  label: string;
  editorPath: string;
  highlighted: boolean;
  lowConfidence: boolean;
  onChange: (text: string) => void;
  onRemove: () => void;
}): React.ReactElement {
  const t = useTranslations('ResumeEditorSections');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: bullet.id,
  });
  return (
    <div
      ref={setNodeRef}
      data-editor-path={editorPath}
      data-editor-id={bullet.id}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-start gap-2 rounded-[var(--radius-sm)] transition-shadow ${isDragging ? 'opacity-60' : ''} ${
        highlighted
          ? 'bg-[var(--color-gold)]/15 ring-2 ring-[var(--color-gold)]'
          : lowConfidence
            ? 'ring-1 ring-[var(--color-gold)]'
            : ''
      }`}
    >
      <button
        type="button"
        aria-label={t('reorderLabel', { label })}
        className="mt-7 shrink-0 cursor-grab rounded p-1 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)] active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <RichTextInline
          ariaLabel={label}
          placeholder={t('describeMeasurableImpact')}
          value={bullet.text}
          onChange={onChange}
          toolbarEnd={
            <span className="inline-flex items-center gap-2">
              {bullet.factIds?.[0] ? (
                <Link
                  href={`/app/facts#fact-${bullet.factIds[0]}`}
                  aria-label={t('labelOpenSourceFact', { label })}
                  title={t('fromYourFacts')}
                  className="inline-flex h-6 items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
                >
                  <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('fromYourFacts')}</span>
                </Link>
              ) : null}
              <BulletStrengthPill bulletId={bullet.id} label={label} />
            </span>
          }
        />
      </div>
      <button
        type="button"
        aria-label={t('removeLabel', { label })}
        className="mt-7 shrink-0 rounded p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
        onClick={onRemove}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function BulletListEditor({
  bullets,
  sectionLabel,
  confidencePath,
  confidence,
  highlightedPath,
  onChange,
}: {
  bullets: BulletItem[];
  sectionLabel: string;
  confidencePath: string;
  confidence: Record<string, number> | null;
  highlightedPath?: string | null;
  onChange: (next: BulletItem[], confidence?: Confidence) => void;
}): React.ReactElement {
  const t = useTranslations('ResumeEditorSections');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd(event: DragEndEvent): void {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = bullets.findIndex((b) => b.id === active.id);
    const newIndex = bullets.findIndex((b) => b.id === over.id);
    if (oldIndex !== -1 && newIndex !== -1) {
      onChange(
        arrayMove(bullets, oldIndex, newIndex),
        moveConfidenceEntry(confidence, confidencePath, oldIndex, newIndex),
      );
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[var(--color-text-secondary)]">
          {t('highlightsBullets')}
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            onChange([...bullets, { id: createStableId(), text: '', confidence: 1.0 }]);
          }}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('addBullet')}
        </Button>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
        accessibility={{
          announcements: {
            onDragStart: ({ active }) => {
              const idx = bullets.findIndex((b) => b.id === active.id);
              return t('pickedUpSectionlabelBulletIdx', { sectionLabel, idx: idx + 1 });
            },
            onDragOver: ({ active, over }) => {
              if (!over) return '';
              const idx = bullets.findIndex((b) => b.id === active.id);
              const overIdx = bullets.findIndex((b) => b.id === over.id);
              return t('sectionlabelBulletIdxMovedToPosition', {
                sectionLabel,
                idx: idx + 1,
                overIdx: overIdx + 1,
              });
            },
            onDragEnd: ({ over }) => {
              if (!over) return t('bulletDropCancelled');
              const overIdx = bullets.findIndex((b) => b.id === over.id);
              return t('droppedSectionlabelBulletAtPositionOveridx', {
                sectionLabel,
                overIdx: overIdx + 1,
              });
            },
            onDragCancel: () => t('bulletReorderCancelled'),
          },
        }}
      >
        <SortableContext items={bullets.map((b) => b.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {bullets.map((bullet, bIdx) => (
              <SortableBullet
                key={bullet.id}
                bullet={bullet}
                label={bulletLabel(sectionLabel, bIdx)}
                editorPath={`${confidencePath}.${String(bIdx)}`}
                highlighted={highlightedPath === `${confidencePath}.${String(bIdx)}`}
                lowConfidence={isLowConfidence(confidence, `${confidencePath}.${String(bIdx)}`)}
                onChange={(text) => {
                  const next = [...bullets];
                  next[bIdx] = { ...bullet, text };
                  onChange(next);
                }}
                onRemove={() => {
                  onChange(
                    bullets.filter((b) => b.id !== bullet.id),
                    removeConfidenceEntry(confidence, confidencePath, bIdx),
                  );
                }}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

export function SortableSectionCard({
  sectionKey,
  hidden,
  onToggleHidden,
  action,
  children,
}: {
  sectionKey: SectionKey;
  hidden: boolean;
  onToggleHidden: () => void;
  action?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  const t = useTranslations('ResumeEditorSections');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: sectionKey,
  });
  const label = SECTION_LABELS[sectionKey];

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-section-key={sectionKey}
      className={`space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 ${
        isDragging ? 'opacity-60 shadow-lg' : ''
      } ${hidden ? 'opacity-65' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={t('reorderLabelSection', { label })}
            className="cursor-grab rounded p-1 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)] active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
          <h2 className="text-base font-semibold text-[var(--color-text)]">{label}</h2>
          {hidden ? (
            <span className="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-[11px] text-[var(--color-text-secondary)]">
              {t('hidden')}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={
              hidden ? t('showLabelSection', { label }) : t('hideLabelSection', { label })
            }
            aria-pressed={hidden}
            onClick={onToggleHidden}
          >
            {hidden ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="sr-only sm:not-sr-only">{hidden ? t('show') : t('hide')}</span>
          </Button>
          {action}
        </div>
      </div>
      {!hidden ? children : null}
    </section>
  );
}

interface SectionBodyProps {
  sectionKey: SectionKey;
  doc: ResumeDocument;
  confidence: Record<string, number> | null;
  highlightedPath?: string | null;
  /** The scores are only passed when entries were moved or removed. */
  onChangeDoc: (next: ResumeDocument, confidence?: Confidence) => void;
}

export function SectionBody({
  sectionKey,
  doc,
  confidence,
  highlightedPath = null,
  onChangeDoc,
}: SectionBodyProps): React.ReactElement {
  const t = useTranslations('ResumeEditorSections');
  const languages = useLanguageOptions();
  function fieldClass(fieldPath: string): string {
    if (highlightedPath === fieldPath) {
      return 'border-[var(--color-gold)] bg-[var(--color-gold)]/15 ring-2 ring-[var(--color-gold)]';
    }
    return isLowConfidence(confidence, fieldPath)
      ? 'border-[var(--color-gold)] bg-[var(--color-gold)]/15'
      : '';
  }

  function highlightWrap(fieldPath: string): string {
    return highlightedPath === fieldPath
      ? 'rounded-[var(--radius-sm)] bg-[var(--color-gold)]/15 ring-2 ring-[var(--color-gold)] transition-shadow'
      : '';
  }

  switch (sectionKey) {
    case 'basics':
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
              {t('fullName')}
              <ConfidenceBadge confidence={confidence} fieldPath="basics.name" />
            </label>
            <Input
              aria-label={t('fullName')}
              className={fieldClass('basics.name')}
              value={doc.basics.name}
              onChange={(e) => {
                onChangeDoc({ ...doc, basics: { ...doc.basics, name: e.target.value } });
              }}
            />
          </div>
          <div data-editor-path="basics.label" className={highlightWrap('basics.label')}>
            <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
              {t('headline')}
            </label>
            <Input
              aria-label={t('headline')}
              value={doc.basics.label ?? ''}
              onChange={(e) => {
                onChangeDoc({
                  ...doc,
                  basics: { ...doc.basics, label: e.target.value || null },
                });
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
              {t('email')}
              <ConfidenceBadge confidence={confidence} fieldPath="basics.email" />
            </label>
            <Input
              aria-label={t('email')}
              className={fieldClass('basics.email')}
              value={doc.basics.email ?? ''}
              onChange={(e) => {
                onChangeDoc({
                  ...doc,
                  basics: { ...doc.basics, email: e.target.value || null },
                });
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
              {t('phone')}
              <ConfidenceBadge confidence={confidence} fieldPath="basics.phone" />
            </label>
            <Input
              aria-label={t('phone')}
              className={fieldClass('basics.phone')}
              value={doc.basics.phone ?? ''}
              onChange={(e) => {
                onChangeDoc({
                  ...doc,
                  basics: { ...doc.basics, phone: e.target.value || null },
                });
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
              {t('website')}
            </label>
            <Input
              aria-label={t('website')}
              placeholder={t('httpsExampleCom')}
              value={doc.basics.url ?? ''}
              onChange={(e) => {
                onChangeDoc({
                  ...doc,
                  basics: { ...doc.basics, url: e.target.value || null },
                });
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
              {t('city')}
            </label>
            <Input
              aria-label={t('city')}
              value={doc.basics.location.city ?? ''}
              onChange={(e) => {
                onChangeDoc({
                  ...doc,
                  basics: {
                    ...doc.basics,
                    location: { ...doc.basics.location, city: e.target.value || null },
                  },
                });
              }}
            />
          </div>
          <div
            data-editor-path="basics.summary"
            className={`sm:col-span-2 ${highlightWrap('basics.summary')}`}
          >
            <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
              {t('summary')}
              <ConfidenceBadge confidence={confidence} fieldPath="basics.summary" />
            </label>
            <RichTextInline
              ariaLabel={t('summary')}
              multiline
              placeholder={t('conciseCareerSummary')}
              value={doc.basics.summary ?? ''}
              onChange={(next) => {
                onChangeDoc({
                  ...doc,
                  basics: { ...doc.basics, summary: next || null },
                });
              }}
            />
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="heading-language"
              className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]"
            >
              {t('headingLanguage')}
            </label>
            <select
              id="heading-language"
              aria-describedby="heading-language-hint"
              value={
                languages.find(({ value }) => doc.meta.locale.startsWith(value))?.value ?? 'en'
              }
              onChange={(e) => {
                onChangeDoc({ ...doc, meta: { ...doc.meta, locale: e.target.value } });
              }}
              className="h-10 w-full max-w-xs rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
            >
              {languages.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <p
              id="heading-language-hint"
              className="mt-1 text-xs text-[var(--color-text-secondary)]"
            >
              {t('headingLanguageHint')}
            </p>
          </div>
        </div>
      );

    case 'work':
      return (
        <div className="space-y-4">
          {doc.work.map((role, rIdx) => (
            <div
              key={role.id}
              className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                  {t('roleRidx', { rIdx: rIdx + 1 })}
                </span>
                <button
                  type="button"
                  aria-label={t('removeRoleRidx', { rIdx: rIdx + 1 })}
                  className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                  onClick={() => {
                    onChangeDoc(
                      { ...doc, work: doc.work.filter((w) => w.id !== role.id) },
                      removeConfidenceEntry(confidence, 'work', rIdx),
                    );
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div
                  data-editor-path={`work.${String(rIdx)}.position`}
                  className={highlightWrap(`work.${String(rIdx)}.position`)}
                >
                  <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                    {t('roleTitle')}
                    <ConfidenceBadge
                      confidence={confidence}
                      fieldPath={`work.${String(rIdx)}.position`}
                    />
                  </label>
                  <Input
                    aria-label={t('workRoleRidx', { rIdx: rIdx + 1 })}
                    className={fieldClass(`work.${String(rIdx)}.position`)}
                    value={role.position}
                    onChange={(e) => {
                      const next = [...doc.work];
                      next[rIdx] = { ...role, position: e.target.value };
                      onChangeDoc({ ...doc, work: next });
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                    {t('company')}
                    <ConfidenceBadge
                      confidence={confidence}
                      fieldPath={`work.${String(rIdx)}.name`}
                    />
                  </label>
                  <Input
                    aria-label={t('workCompanyRidx', { rIdx: rIdx + 1 })}
                    className={fieldClass(`work.${String(rIdx)}.name`)}
                    value={role.name}
                    onChange={(e) => {
                      const next = [...doc.work];
                      next[rIdx] = { ...role, name: e.target.value };
                      onChangeDoc({ ...doc, work: next });
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                    {t('startDate')}
                    <ConfidenceBadge
                      confidence={confidence}
                      fieldPath={`work.${String(rIdx)}.startDate`}
                    />
                  </label>
                  <Input
                    aria-label={t('workStartDateRidx', { rIdx: rIdx + 1 })}
                    className={fieldClass(`work.${String(rIdx)}.startDate`)}
                    value={role.startDate ?? ''}
                    onChange={(e) => {
                      const next = [...doc.work];
                      next[rIdx] = { ...role, startDate: e.target.value || null };
                      onChangeDoc({ ...doc, work: next });
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                    {t('endDate')}
                    <ConfidenceBadge
                      confidence={confidence}
                      fieldPath={`work.${String(rIdx)}.endDate`}
                    />
                  </label>
                  <Input
                    aria-label={t('workEndDateRidx', { rIdx: rIdx + 1 })}
                    className={fieldClass(`work.${String(rIdx)}.endDate`)}
                    value={role.endDate ?? ''}
                    onChange={(e) => {
                      const next = [...doc.work];
                      next[rIdx] = { ...role, endDate: e.target.value || null };
                      onChangeDoc({ ...doc, work: next });
                    }}
                  />
                </div>
              </div>
              <BulletListEditor
                bullets={role.highlights}
                sectionLabel={t('roleRidx2', { rIdx: rIdx + 1 })}
                confidencePath={`work.${String(rIdx)}.highlights`}
                confidence={confidence}
                highlightedPath={highlightedPath}
                onChange={(highlights, scores) => {
                  const next = [...doc.work];
                  next[rIdx] = { ...role, highlights };
                  onChangeDoc({ ...doc, work: next }, scores);
                }}
              />
            </div>
          ))}
        </div>
      );

    case 'education':
      return (
        <div className="space-y-3">
          {doc.education.map((edu, eIdx) => (
            <div
              key={edu.id}
              data-editor-path={`education.${String(eIdx)}.studyType`}
              className={`grid gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4 sm:grid-cols-3 ${highlightWrap(`education.${String(eIdx)}.studyType`)}`}
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                  {t('degreeProgram')}
                  <ConfidenceBadge
                    confidence={confidence}
                    fieldPath={`education.${String(eIdx)}.studyType`}
                  />
                </label>
                <Input
                  aria-label={t('educationDegreeEidx', { eIdx: eIdx + 1 })}
                  className={fieldClass(`education.${String(eIdx)}.studyType`)}
                  value={edu.studyType ?? ''}
                  onChange={(e) => {
                    const next = [...doc.education];
                    next[eIdx] = { ...edu, studyType: e.target.value || null };
                    onChangeDoc({ ...doc, education: next });
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                  {t('institution')}
                  <ConfidenceBadge
                    confidence={confidence}
                    fieldPath={`education.${String(eIdx)}.institution`}
                  />
                </label>
                <Input
                  aria-label={t('educationInstitutionEidx', { eIdx: eIdx + 1 })}
                  className={fieldClass(`education.${String(eIdx)}.institution`)}
                  value={edu.institution}
                  onChange={(e) => {
                    const next = [...doc.education];
                    next[eIdx] = { ...edu, institution: e.target.value };
                    onChangeDoc({ ...doc, education: next });
                  }}
                />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                    {t('graduationYear')}
                    <ConfidenceBadge
                      confidence={confidence}
                      fieldPath={`education.${String(eIdx)}.endDate`}
                    />
                  </label>
                  <Input
                    aria-label={t('educationYearEidx', { eIdx: eIdx + 1 })}
                    className={fieldClass(`education.${String(eIdx)}.endDate`)}
                    value={edu.endDate ?? ''}
                    onChange={(e) => {
                      const next = [...doc.education];
                      next[eIdx] = { ...edu, endDate: e.target.value || null };
                      onChangeDoc({ ...doc, education: next });
                    }}
                  />
                </div>
                <button
                  type="button"
                  aria-label={t('removeEducationEidx', { eIdx: eIdx + 1 })}
                  className="mb-2 text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                  onClick={() => {
                    onChangeDoc(
                      { ...doc, education: doc.education.filter((x) => x.id !== edu.id) },
                      removeConfidenceEntry(confidence, 'education', eIdx),
                    );
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      );

    case 'skills':
      return (
        <div className="space-y-3">
          {doc.skills.map((skill, sIdx) => (
            <div
              key={skill.id}
              data-editor-path={`skills.${String(sIdx)}.keywords`}
              className={`grid gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4 sm:grid-cols-[180px_1fr_auto] ${highlightWrap(`skills.${String(sIdx)}.keywords`)}`}
            >
              <Input
                aria-label={t('skillGroupSidx', { sIdx: sIdx + 1 })}
                placeholder={t('category')}
                value={skill.name}
                onChange={(e) => {
                  const next = [...doc.skills];
                  next[sIdx] = { ...skill, name: e.target.value };
                  onChangeDoc({ ...doc, skills: next });
                }}
              />
              <KeywordsInput
                keywords={skill.keywords}
                onChange={(keywords) => {
                  const next = [...doc.skills];
                  next[sIdx] = { ...skill, keywords };
                  onChangeDoc({ ...doc, skills: next });
                }}
              />
              <button
                type="button"
                aria-label={t('removeSkillGroupSidx', { sIdx: sIdx + 1 })}
                className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                onClick={() => {
                  onChangeDoc({
                    ...doc,
                    skills: doc.skills.filter((x) => x.id !== skill.id),
                  });
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      );

    case 'projects':
      return (
        <div className="space-y-4">
          {doc.projects.map((proj, pIdx) => (
            <div
              key={proj.id}
              className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                  {t('projectPidx', { pIdx: pIdx + 1 })}
                </span>
                <button
                  type="button"
                  aria-label={t('removeProjectPidx', { pIdx: pIdx + 1 })}
                  className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                  onClick={() => {
                    onChangeDoc({
                      ...doc,
                      projects: doc.projects.filter((p) => p.id !== proj.id),
                    });
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                    {t('projectName')}
                  </label>
                  <Input
                    aria-label={t('projectNamePidx', { pIdx: pIdx + 1 })}
                    value={proj.name}
                    onChange={(e) => {
                      const next = [...doc.projects];
                      next[pIdx] = { ...proj, name: e.target.value };
                      onChangeDoc({ ...doc, projects: next });
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                    {t('startDate')}
                  </label>
                  <Input
                    aria-label={t('projectStartDatePidx', { pIdx: pIdx + 1 })}
                    value={proj.startDate ?? ''}
                    onChange={(e) => {
                      const next = [...doc.projects];
                      next[pIdx] = { ...proj, startDate: e.target.value || null };
                      onChangeDoc({ ...doc, projects: next });
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                    {t('endDate')}
                  </label>
                  <Input
                    aria-label={t('projectEndDatePidx', { pIdx: pIdx + 1 })}
                    value={proj.endDate ?? ''}
                    onChange={(e) => {
                      const next = [...doc.projects];
                      next[pIdx] = { ...proj, endDate: e.target.value || null };
                      onChangeDoc({ ...doc, projects: next });
                    }}
                  />
                </div>
              </div>
              <div
                data-editor-path={`projects.${String(pIdx)}.description`}
                className={highlightWrap(`projects.${String(pIdx)}.description`)}
              >
                <label className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
                  {t('description')}
                </label>
                <Input
                  aria-label={t('projectDescriptionPidx', { pIdx: pIdx + 1 })}
                  value={proj.description ?? ''}
                  onChange={(e) => {
                    const next = [...doc.projects];
                    next[pIdx] = { ...proj, description: e.target.value || null };
                    onChangeDoc({ ...doc, projects: next });
                  }}
                />
              </div>
              <BulletListEditor
                bullets={proj.highlights}
                sectionLabel={t('projectPidx2', { pIdx: pIdx + 1 })}
                confidencePath={`projects.${String(pIdx)}.highlights`}
                confidence={confidence}
                highlightedPath={highlightedPath}
                onChange={(highlights, scores) => {
                  const next = [...doc.projects];
                  next[pIdx] = { ...proj, highlights };
                  onChangeDoc({ ...doc, projects: next }, scores);
                }}
              />
            </div>
          ))}
        </div>
      );

    case 'certificates':
      return (
        <div className="space-y-3">
          {doc.certificates.map((cert, cIdx) => (
            <div
              key={cert.id}
              data-editor-path={`certificates.${String(cIdx)}.name`}
              className={`grid gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4 sm:grid-cols-[1fr_1fr_120px_auto] ${highlightWrap(`certificates.${String(cIdx)}.name`)}`}
            >
              <Input
                aria-label={t('certificateNameCidx', { cIdx: cIdx + 1 })}
                placeholder={t('certificationName')}
                value={cert.name}
                onChange={(e) => {
                  const next = [...doc.certificates];
                  next[cIdx] = { ...cert, name: e.target.value };
                  onChangeDoc({ ...doc, certificates: next });
                }}
              />
              <Input
                aria-label={t('certificateIssuerCidx', { cIdx: cIdx + 1 })}
                placeholder={t('issuer')}
                value={cert.issuer ?? ''}
                onChange={(e) => {
                  const next = [...doc.certificates];
                  next[cIdx] = { ...cert, issuer: e.target.value || null };
                  onChangeDoc({ ...doc, certificates: next });
                }}
              />
              <Input
                aria-label={t('certificateDateCidx', { cIdx: cIdx + 1 })}
                placeholder={t('year')}
                value={cert.date ?? ''}
                onChange={(e) => {
                  const next = [...doc.certificates];
                  next[cIdx] = { ...cert, date: e.target.value || null };
                  onChangeDoc({ ...doc, certificates: next });
                }}
              />
              <button
                type="button"
                aria-label={t('removeCertificateCidx', { cIdx: cIdx + 1 })}
                className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                onClick={() => {
                  onChangeDoc({
                    ...doc,
                    certificates: doc.certificates.filter((x) => x.id !== cert.id),
                  });
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      );

    case 'languages':
      return (
        <div className="space-y-3">
          {doc.languages.map((lang, lIdx) => (
            <div
              key={lang.id}
              data-editor-path={`languages.${String(lIdx)}.language`}
              className={`grid gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4 sm:grid-cols-[1fr_1fr_auto] ${highlightWrap(`languages.${String(lIdx)}.language`)}`}
            >
              <Input
                aria-label={t('languageLidx', { lIdx: lIdx + 1 })}
                placeholder={t('language')}
                value={lang.language}
                onChange={(e) => {
                  const next = [...doc.languages];
                  next[lIdx] = { ...lang, language: e.target.value };
                  onChangeDoc({ ...doc, languages: next });
                }}
              />
              <Input
                aria-label={t('fluencyLidx', { lIdx: lIdx + 1 })}
                placeholder={t('fluencyEGNativeC1')}
                value={lang.fluency ?? ''}
                onChange={(e) => {
                  const next = [...doc.languages];
                  next[lIdx] = { ...lang, fluency: e.target.value || null };
                  onChangeDoc({ ...doc, languages: next });
                }}
              />
              <button
                type="button"
                aria-label={t('removeLanguageLidx', { lIdx: lIdx + 1 })}
                className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                onClick={() => {
                  onChangeDoc({
                    ...doc,
                    languages: doc.languages.filter((x) => x.id !== lang.id),
                  });
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      );

    case 'volunteer':
      return (
        <div className="space-y-4">
          {doc.volunteer.map((vol, vIdx) => (
            <div
              key={vol.id}
              data-editor-path={`volunteer.${String(vIdx)}.position`}
              className={`space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4 ${highlightWrap(`volunteer.${String(vIdx)}.position`)}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                  {t('volunteeringVidx', { vIdx: vIdx + 1 })}
                </span>
                <button
                  type="button"
                  aria-label={t('removeVolunteerVidx', { vIdx: vIdx + 1 })}
                  className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                  onClick={() => {
                    onChangeDoc({
                      ...doc,
                      volunteer: doc.volunteer.filter((v) => v.id !== vol.id),
                    });
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  aria-label={t('volunteerRoleVidx', { vIdx: vIdx + 1 })}
                  placeholder={t('role')}
                  value={vol.position}
                  onChange={(e) => {
                    const next = [...doc.volunteer];
                    next[vIdx] = { ...vol, position: e.target.value };
                    onChangeDoc({ ...doc, volunteer: next });
                  }}
                />
                <Input
                  aria-label={t('volunteerOrganizationVidx', { vIdx: vIdx + 1 })}
                  placeholder={t('organization')}
                  value={vol.organization}
                  onChange={(e) => {
                    const next = [...doc.volunteer];
                    next[vIdx] = { ...vol, organization: e.target.value };
                    onChangeDoc({ ...doc, volunteer: next });
                  }}
                />
                <Input
                  aria-label={t('volunteerStartDateVidx', { vIdx: vIdx + 1 })}
                  placeholder={t('startDate2')}
                  value={vol.startDate ?? ''}
                  onChange={(e) => {
                    const next = [...doc.volunteer];
                    next[vIdx] = { ...vol, startDate: e.target.value || null };
                    onChangeDoc({ ...doc, volunteer: next });
                  }}
                />
                <Input
                  aria-label={t('volunteerEndDateVidx', { vIdx: vIdx + 1 })}
                  placeholder={t('endDate2')}
                  value={vol.endDate ?? ''}
                  onChange={(e) => {
                    const next = [...doc.volunteer];
                    next[vIdx] = { ...vol, endDate: e.target.value || null };
                    onChangeDoc({ ...doc, volunteer: next });
                  }}
                />
              </div>
              <BulletListEditor
                bullets={vol.highlights}
                sectionLabel={t('volunteerVidx', { vIdx: vIdx + 1 })}
                confidencePath={`volunteer.${String(vIdx)}.highlights`}
                confidence={confidence}
                highlightedPath={highlightedPath}
                onChange={(highlights, scores) => {
                  const next = [...doc.volunteer];
                  next[vIdx] = { ...vol, highlights };
                  onChangeDoc({ ...doc, volunteer: next }, scores);
                }}
              />
            </div>
          ))}
        </div>
      );
  }
}
