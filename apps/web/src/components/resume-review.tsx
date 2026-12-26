'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { Badge, Button, Input } from '@resumeai/ui';

import {
  clearImportWarnings,
  createStableId,
  getResume,
  isLowConfidence,
  parseKeywords,
  readImportWarnings,
  removeConfidenceEntry,
  ResumeApiError,
  ResumeConflictError,
  saveResumeVersion,
  type ResumeConflictPayload,
  type ResumeDocument,
  type ResumeRecord,
} from '@/lib/resumes-api';

interface ResumeReviewProps {
  resumeId: string;
}

function ConfidenceBadge({
  confidence,
  fieldPath,
}: {
  confidence: Record<string, number> | null;
  fieldPath: string;
}): React.ReactElement | null {
  const score = confidence?.[fieldPath];
  if (typeof score !== 'number') return null;
  const pct = Math.round(score * 100);
  if (isLowConfidence(confidence, fieldPath)) {
    return (
      <span className="ml-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium bg-[var(--color-gold)]/15 text-[var(--color-text)]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Review ({pct}%)
      </span>
    );
  }
  return (
    <span className="ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-[var(--color-success-soft)] text-[var(--color-success)]">
      {pct}%
    </span>
  );
}

/** Keeps the typed text as is, so commas and spaces survive until the next keyword is typed. */
export function KeywordsInput({
  keywords,
  onChange,
}: {
  keywords: string[];
  onChange: (keywords: string[]) => void;
}): React.ReactElement {
  const [text, setText] = React.useState(keywords.join(', '));
  const current = keywords.join(',');
  // Follow changes made elsewhere, such as reloading the server copy.
  if (parseKeywords(text).join(',') !== current) setText(keywords.join(', '));
  return (
    <Input
      aria-label="Skills in this group"
      placeholder="Comma-separated skills"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseKeywords(e.target.value));
      }}
    />
  );
}

export function ResumeReview({ resumeId }: ResumeReviewProps): React.ReactElement {
  const [record, setRecord] = React.useState<ResumeRecord | null>(null);
  const [title, setTitle] = React.useState('');
  const [doc, setDoc] = React.useState<ResumeDocument | null>(null);
  const [version, setVersion] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [conflict, setConflict] = React.useState<ResumeConflictPayload | null>(null);
  const [showSource, setShowSource] = React.useState(true);
  const [warnings, setWarnings] = React.useState<string[]>([]);

  React.useEffect(() => {
    setWarnings(readImportWarnings(resumeId));
  }, [resumeId]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getResume(resumeId)
      .then((loaded) => {
        if (!active) return;
        setRecord(loaded);
        setTitle(loaded.title);
        setDoc(loaded.content);
        setVersion(loaded.version);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof ResumeApiError ? err.message : 'Unable to load resume.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [resumeId]);

  const confidence = record?.confidence ?? null;
  const lowCount = React.useMemo(() => {
    if (!confidence) return 0;
    return Object.keys(confidence).filter((k) => isLowConfidence(confidence, k)).length;
  }, [confidence]);

  async function handleSave(overrideVersion?: number): Promise<void> {
    if (!doc) return;
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const targetVersion = overrideVersion ?? version;
      const updated = await saveResumeVersion(resumeId, {
        version: targetVersion,
        title: title.trim() || 'Untitled Resume',
        content: doc,
        confidence,
        change_summary:
          overrideVersion !== undefined
            ? `Resolved conflict and saved over v${String(targetVersion)}`
            : `Saved from review screen`,
      });
      setRecord(updated);
      setTitle(updated.title);
      setDoc(updated.content);
      setVersion(updated.version);
      setConflict(null);
      setSavedNotice(`Saved version v${String(updated.version)}.`);
    } catch (err: unknown) {
      if (err instanceof ResumeConflictError) {
        // Keep ALL unsaved edits in memory so the user never loses work.
        setConflict(err.conflict);
      } else {
        setError(err instanceof ResumeApiError ? err.message : 'Failed to save resume.');
      }
    } finally {
      setSaving(false);
    }
  }

  function handleReloadServerCopy(): void {
    if (!conflict) return;
    const latest = conflict.current_resume;
    setRecord(latest);
    setTitle(latest.title);
    setDoc(latest.content);
    setVersion(latest.version);
    setConflict(null);
    setSavedNotice(`Reloaded latest server copy (v${String(latest.version)}).`);
  }

  function dropConfidence(listPath: string, index: number): void {
    setRecord((prev) =>
      prev
        ? { ...prev, confidence: removeConfidenceEntry(prev.confidence, listPath, index) }
        : prev,
    );
  }

  function fieldClass(fieldPath: string): string {
    return isLowConfidence(confidence, fieldPath)
      ? 'border-[var(--color-gold)] bg-[var(--color-gold)]/15'
      : '';
  }

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-[var(--color-text-secondary)]">
        Loading resume review…
      </div>
    );
  }

  if (error && !doc) {
    return (
      <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <p className="text-sm text-[var(--color-danger)]">{error}</p>
        <Link href="/app/resumes" className="text-sm font-medium text-[var(--color-primary)]">
          ← Back to Resumes
        </Link>
      </section>
    );
  }

  if (!doc || !record) return <div />;

  const isBlank =
    !doc.basics.name &&
    doc.work.length === 0 &&
    doc.education.length === 0 &&
    doc.skills.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/app/resumes"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All Resumes
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
              Import Review &amp; Editor
            </h1>
            <Badge variant="outline">v{version}</Badge>
            {lowCount > 0 ? (
              <Badge
                variant="outline"
                className="border-[var(--color-gold)] text-[var(--color-text)]"
              >
                {lowCount} field{lowCount === 1 ? '' : 's'} to review
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline">
            <Link href={`/app/resumes/${resumeId}/design`}>
              <Palette className="h-4 w-4" aria-hidden="true" />
              Design &amp; Export
            </Link>
          </Button>
          {record.source_text ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowSource((prev) => !prev);
              }}
            >
              {showSource ? 'Hide Source Text' : 'Show Source Text'}
            </Button>
          ) : null}
          <Button
            type="button"
            disabled={saving}
            onClick={() => {
              void handleSave();
            }}
            className="gap-2"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? 'Saving…' : 'Confirm & Save'}
          </Button>
        </div>
      </div>

      {conflict ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border p-4 text-sm border-[var(--color-gold)] bg-[var(--color-gold)]/15 text-[var(--color-text)]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="space-y-3">
              <div>
                <p className="font-semibold">Version conflict detected (409)</p>
                <p className="mt-1">
                  Your edits are based on <strong>v{conflict.expected_version}</strong>, but the
                  server now has <strong>v{conflict.current_version}</strong>. None of your unsaved
                  changes were lost.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleReloadServerCopy}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Reload latest (v{conflict.current_version})
                </Button>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void handleSave(conflict.current_version);
                  }}
                >
                  Keep my edits &amp; save as v{conflict.current_version + 1}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {warnings.length > 0 ? (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm border-[var(--color-gold)] bg-[var(--color-gold)]/15 text-[var(--color-text)]"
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
            Dismiss
          </button>
        </div>
      ) : null}

      {savedNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[var(--radius-md)] border px-4 py-2.5 text-sm border-[var(--color-success)]/30 bg-[var(--color-success-soft)] text-[var(--color-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{savedNotice}</span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border px-4 py-2.5 text-sm border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}

      {isBlank ? (
        <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-text-secondary)]">
          <p className="font-medium text-[var(--color-text)]">Guided start</p>
          <p className="mt-1">
            Fill in your name and contact details, then add your most recent role, education, and
            key skills. Click <strong>Confirm &amp; Save</strong> to store version snapshots as you
            go.
          </p>
        </div>
      ) : null}

      <div className={record.source_text && showSource ? 'grid gap-6 xl:grid-cols-2' : 'space-y-6'}>
        <div className="space-y-6">
          <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">
              Resume Title &amp; Basics
            </h2>
            <div className="space-y-4">
              <div>
                <label htmlFor="resume-title" className="mb-1 block text-xs font-medium">
                  Document Title
                </label>
                <Input
                  id="resume-title"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                  }}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="basics-name" className="mb-1 block text-xs font-medium">
                    Full Name
                    <ConfidenceBadge confidence={confidence} fieldPath="basics.name" />
                  </label>
                  <Input
                    id="basics-name"
                    placeholder="e.g. Areeba Ali Siddiqui"
                    className={fieldClass('basics.name')}
                    value={doc.basics.name}
                    onChange={(e) => {
                      setDoc({ ...doc, basics: { ...doc.basics, name: e.target.value } });
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="basics-label" className="mb-1 block text-xs font-medium">
                    Headline / Role
                  </label>
                  <Input
                    id="basics-label"
                    placeholder="e.g. Senior Backend Engineer"
                    value={doc.basics.label ?? ''}
                    onChange={(e) => {
                      setDoc({ ...doc, basics: { ...doc.basics, label: e.target.value } });
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="basics-email" className="mb-1 block text-xs font-medium">
                    Email
                    <ConfidenceBadge confidence={confidence} fieldPath="basics.email" />
                  </label>
                  <Input
                    id="basics-email"
                    type="email"
                    placeholder="you@example.com"
                    className={fieldClass('basics.email')}
                    value={doc.basics.email ?? ''}
                    onChange={(e) => {
                      setDoc({ ...doc, basics: { ...doc.basics, email: e.target.value } });
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="basics-phone" className="mb-1 block text-xs font-medium">
                    Phone
                    <ConfidenceBadge confidence={confidence} fieldPath="basics.phone" />
                  </label>
                  <Input
                    id="basics-phone"
                    placeholder="+1 555 0100"
                    className={fieldClass('basics.phone')}
                    value={doc.basics.phone ?? ''}
                    onChange={(e) => {
                      setDoc({ ...doc, basics: { ...doc.basics, phone: e.target.value } });
                    }}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="basics-summary" className="mb-1 block text-xs font-medium">
                  Professional Summary
                  <ConfidenceBadge confidence={confidence} fieldPath="basics.summary" />
                </label>
                <textarea
                  id="basics-summary"
                  rows={3}
                  placeholder="Write 2–3 sentences summarizing your impact, domain, and strengths."
                  className={`w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-text)] ${fieldClass('basics.summary')}`}
                  value={doc.basics.summary ?? ''}
                  onChange={(e) => {
                    setDoc({ ...doc, basics: { ...doc.basics, summary: e.target.value } });
                  }}
                />
              </div>
            </div>
          </section>

          <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--color-text)]">Work Experience</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={() => {
                  setDoc({
                    ...doc,
                    work: [
                      ...doc.work,
                      {
                        id: createStableId(),
                        name: '',
                        position: '',
                        startDate: '',
                        endDate: '',
                        highlights: [{ id: createStableId(), text: '' }],
                      },
                    ],
                  });
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Role
              </Button>
            </div>
            <div className="space-y-4">
              {doc.work.length === 0 ? (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  No roles yet. Add your most recent position with quantified bullet points.
                </p>
              ) : (
                doc.work.map((role, rIdx) => (
                  <div
                    key={role.id}
                    className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                        Role {rIdx + 1}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove role ${String(rIdx + 1)}`}
                        className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                        onClick={() => {
                          setDoc({ ...doc, work: doc.work.filter((w) => w.id !== role.id) });
                          dropConfidence('work', rIdx);
                        }}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          Job Title
                          <ConfidenceBadge
                            confidence={confidence}
                            fieldPath={`work.${String(rIdx)}.position`}
                          />
                        </label>
                        <Input
                          className={fieldClass(`work.${String(rIdx)}.position`)}
                          value={role.position}
                          onChange={(e) => {
                            const next = [...doc.work];
                            next[rIdx] = { ...role, position: e.target.value };
                            setDoc({ ...doc, work: next });
                          }}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          Company
                          <ConfidenceBadge
                            confidence={confidence}
                            fieldPath={`work.${String(rIdx)}.name`}
                          />
                        </label>
                        <Input
                          className={fieldClass(`work.${String(rIdx)}.name`)}
                          value={role.name}
                          onChange={(e) => {
                            const next = [...doc.work];
                            next[rIdx] = { ...role, name: e.target.value };
                            setDoc({ ...doc, work: next });
                          }}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          Start Date
                          <ConfidenceBadge
                            confidence={confidence}
                            fieldPath={`work.${String(rIdx)}.startDate`}
                          />
                        </label>
                        <Input
                          placeholder="e.g. Jan 2022"
                          className={fieldClass(`work.${String(rIdx)}.startDate`)}
                          value={role.startDate ?? ''}
                          onChange={(e) => {
                            const next = [...doc.work];
                            next[rIdx] = { ...role, startDate: e.target.value };
                            setDoc({ ...doc, work: next });
                          }}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          End Date
                          <ConfidenceBadge
                            confidence={confidence}
                            fieldPath={`work.${String(rIdx)}.endDate`}
                          />
                        </label>
                        <Input
                          placeholder="Present"
                          className={fieldClass(`work.${String(rIdx)}.endDate`)}
                          value={role.endDate ?? ''}
                          onChange={(e) => {
                            const next = [...doc.work];
                            next[rIdx] = { ...role, endDate: e.target.value };
                            setDoc({ ...doc, work: next });
                          }}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">Highlights (stable IDs)</span>
                        <button
                          type="button"
                          className="text-xs font-medium text-[var(--color-primary)] hover:underline"
                          onClick={() => {
                            const next = [...doc.work];
                            next[rIdx] = {
                              ...role,
                              highlights: [...role.highlights, { id: createStableId(), text: '' }],
                            };
                            setDoc({ ...doc, work: next });
                          }}
                        >
                          + Add bullet
                        </button>
                      </div>
                      {role.highlights.map((bullet, bIdx) => (
                        <div key={bullet.id} className="flex items-start gap-2">
                          <Input
                            aria-label={`Role ${String(rIdx + 1)} bullet ${String(bIdx + 1)}`}
                            className={fieldClass(
                              `work.${String(rIdx)}.highlights.${String(bIdx)}`,
                            )}
                            value={bullet.text}
                            onChange={(e) => {
                              const nextBullets = [...role.highlights];
                              nextBullets[bIdx] = { ...bullet, text: e.target.value };
                              const next = [...doc.work];
                              next[rIdx] = { ...role, highlights: nextBullets };
                              setDoc({ ...doc, work: next });
                            }}
                          />
                          <button
                            type="button"
                            aria-label={`Remove bullet ${String(bIdx + 1)}`}
                            className="mt-2 text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                            onClick={() => {
                              const next = [...doc.work];
                              next[rIdx] = {
                                ...role,
                                highlights: role.highlights.filter((b) => b.id !== bullet.id),
                              };
                              setDoc({ ...doc, work: next });
                              dropConfidence(`work.${String(rIdx)}.highlights`, bIdx);
                            }}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--color-text)]">Education</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={() => {
                  setDoc({
                    ...doc,
                    education: [
                      ...doc.education,
                      {
                        id: createStableId(),
                        institution: '',
                        studyType: '',
                        endDate: '',
                        courses: [],
                      },
                    ],
                  });
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Education
              </Button>
            </div>
            <div className="space-y-3">
              {doc.education.length === 0 ? (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  No education entries yet. Add your degree, school, and graduation year.
                </p>
              ) : (
                doc.education.map((edu, eIdx) => (
                  <div
                    key={edu.id}
                    className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4 sm:grid-cols-3"
                  >
                    <Input
                      placeholder="Institution"
                      className={fieldClass(`education.${String(eIdx)}.institution`)}
                      value={edu.institution}
                      onChange={(e) => {
                        const next = [...doc.education];
                        next[eIdx] = { ...edu, institution: e.target.value };
                        setDoc({ ...doc, education: next });
                      }}
                    />
                    <Input
                      placeholder="Degree / Study Type"
                      className={fieldClass(`education.${String(eIdx)}.studyType`)}
                      value={edu.studyType ?? ''}
                      onChange={(e) => {
                        const next = [...doc.education];
                        next[eIdx] = { ...edu, studyType: e.target.value };
                        setDoc({ ...doc, education: next });
                      }}
                    />
                    <div className="flex gap-2">
                      <Input
                        placeholder="Year"
                        className={fieldClass(`education.${String(eIdx)}.endDate`)}
                        value={edu.endDate ?? ''}
                        onChange={(e) => {
                          const next = [...doc.education];
                          next[eIdx] = { ...edu, endDate: e.target.value };
                          setDoc({ ...doc, education: next });
                        }}
                      />
                      <button
                        type="button"
                        aria-label={`Remove education ${String(eIdx + 1)}`}
                        className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                        onClick={() => {
                          setDoc({
                            ...doc,
                            education: doc.education.filter((x) => x.id !== edu.id),
                          });
                          dropConfidence('education', eIdx);
                        }}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--color-text)]">Skills</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={() => {
                  setDoc({
                    ...doc,
                    skills: [...doc.skills, { id: createStableId(), name: 'Skills', keywords: [] }],
                  });
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Group
              </Button>
            </div>
            <div className="space-y-3">
              {doc.skills.length === 0 ? (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  No skills yet. Group your skills (e.g. Languages, Frameworks, Cloud).
                </p>
              ) : (
                doc.skills.map((skill, sIdx) => (
                  <div key={skill.id} className="grid gap-2 sm:grid-cols-[180px_1fr_auto]">
                    <Input
                      placeholder="Category"
                      value={skill.name}
                      onChange={(e) => {
                        const next = [...doc.skills];
                        next[sIdx] = { ...skill, name: e.target.value };
                        setDoc({ ...doc, skills: next });
                      }}
                    />
                    <KeywordsInput
                      keywords={skill.keywords}
                      onChange={(keywords) => {
                        const next = [...doc.skills];
                        next[sIdx] = { ...skill, keywords };
                        setDoc({ ...doc, skills: next });
                      }}
                    />
                    <button
                      type="button"
                      aria-label={`Remove skill group ${String(sIdx + 1)}`}
                      className="px-2 text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                      onClick={() => {
                        setDoc({ ...doc, skills: doc.skills.filter((x) => x.id !== skill.id) });
                      }}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {record.source_text && showSource ? (
          <section className="h-fit rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 xl:sticky xl:top-20">
            <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">
              Original Source Text
            </h2>
            <pre className="max-h-[75vh] overflow-auto whitespace-pre-wrap rounded-[var(--radius-md)] bg-[var(--color-surface-2)] p-4 font-mono text-xs leading-relaxed text-[var(--color-text)]">
              {record.source_text}
            </pre>
          </section>
        ) : null}
      </div>
    </div>
  );
}
