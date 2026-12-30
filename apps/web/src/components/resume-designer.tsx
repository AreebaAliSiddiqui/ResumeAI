'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Download, Save, ScanText } from 'lucide-react';
import {
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@resumeai/ui';

import { AtsLensPanel } from '@/components/ats-lens';
import { FormMessage } from '@/components/form-message';
import { ResumePageFrame } from '@/components/resume-page-frame';
import { getAtsReport, type AtsReport } from '@/lib/ats-api';
import {
  DEFAULT_STYLE,
  downloadResumeText,
  exportResume,
  getResume,
  listTemplates,
  previewResume,
  ResumeApiError,
  ResumeConflictError,
  saveResumeVersion,
  type ResumePreview,
  type ResumeRecord,
  type ResumeStyle,
  type ResumeTemplate,
} from '@/lib/resumes-api';

const PREVIEW_DELAY_MS = 250;
const ACCENT_COLORS = [
  { value: '#164534', name: 'Forest' },
  { value: '#1D4E89', name: 'Blue' },
  { value: '#9A3412', name: 'Rust' },
  { value: '#6B21A8', name: 'Purple' },
  { value: '#202820', name: 'Charcoal' },
];
// The select component does not allow an empty value.
const TEMPLATE_FONTS = 'template';
const FONT_OPTIONS = [
  { value: TEMPLATE_FONTS, label: 'Template default' },
  { value: 'inter', label: 'Inter' },
  { value: 'source-sans', label: 'Source Sans' },
  { value: 'source-serif', label: 'Source Serif' },
  { value: 'lora-source-sans', label: 'Lora + Source Sans' },
];
const EXPORTS = [
  { format: 'pdf', label: 'PDF' },
  { format: 'docx', label: 'DOCX' },
  { format: 'text', label: 'Plain text' },
  { format: 'json', label: 'JSON' },
] as const;
type ExportFormat = (typeof EXPORTS)[number]['format'];
type Action = 'save' | 'ats' | ExportFormat;

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ResumeApiError ? err.message : fallback;
}

function startDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}): React.ReactElement {
  const id = React.useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium">
        {label}
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ResumeDesigner({ resumeId }: { resumeId: string }): React.ReactElement {
  const [record, setRecord] = React.useState<ResumeRecord | null>(null);
  const [templates, setTemplates] = React.useState<ResumeTemplate[]>([]);
  const [templateId, setTemplateId] = React.useState<string | null>(null);
  const [style, setStyle] = React.useState<ResumeStyle>(DEFAULT_STYLE);
  const [preview, setPreview] = React.useState<ResumePreview | null>(null);
  const [pageCount, setPageCount] = React.useState(1);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<Action | null>(null);
  const [lastAction, setLastAction] = React.useState<Action>('save');
  const [atsReport, setAtsReport] = React.useState<AtsReport | null>(null);
  const exportAbort = React.useRef<AbortController | null>(null);
  // Counts changes, to notice one that was made while the PDF was being read.
  const designChanges = React.useRef(0);

  React.useEffect(() => {
    let active = true;
    Promise.all([getResume(resumeId), listTemplates()])
      .then(([loaded, available]) => {
        if (!active) return;
        const fallback = available.find((t) => t.is_default) ?? available[0];
        setRecord(loaded);
        setTemplates(available);
        setTemplateId(loaded.template_id ?? fallback?.id ?? null);
        setStyle({ ...DEFAULT_STYLE, ...loaded.content.meta.style });
      })
      .catch((err: unknown) => {
        if (active) setLoadError(messageOf(err, 'Unable to load this resume.'));
      });
    return () => {
      active = false;
      exportAbort.current?.abort();
    };
  }, [resumeId]);

  const content = React.useMemo(
    () => record && { ...record.content, meta: { ...record.content.meta, style } },
    [record, style],
  );

  React.useEffect(() => {
    if (!content || templates.length === 0) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewResume(
        content,
        templates.map((t) => t.slug),
        controller.signal,
      )
        .then((next) => {
          setPreview(next);
          setPreviewError(null);
        })
        .catch((err: unknown) => {
          if (!controller.signal.aborted) {
            setPreviewError(messageOf(err, 'The preview could not be updated.'));
          }
        });
    }, PREVIEW_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [content, templates]);

  if (loadError) {
    return (
      <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {loadError}
        </p>
        <Link href="/app/resumes" className="text-sm font-medium text-[var(--color-primary)]">
          ← Back to Resumes
        </Link>
      </section>
    );
  }

  if (!record || !content) {
    return (
      <p className="py-12 text-center text-sm text-[var(--color-text-secondary)]">
        Loading design options…
      </p>
    );
  }

  const template = templates.find((t) => t.id === templateId);
  const page = template && preview?.pages[template.slug];
  const templateAccent = template?.layout_config.accent;
  const accent =
    style.accentColor ?? (typeof templateAccent === 'string' ? templateAccent : '#164534');
  const savedStyle = { ...DEFAULT_STYLE, ...record.content.meta.style };
  const dirty =
    templateId !== record.template_id ||
    (Object.keys(DEFAULT_STYLE) as (keyof ResumeStyle)[]).some((k) => savedStyle[k] !== style[k]);

  // Shown next to the button that was used, so it is on screen when it appears.
  const result = error ? (
    <FormMessage tone="error">{error}</FormMessage>
  ) : notice ? (
    <FormMessage tone="success">{notice}</FormMessage>
  ) : null;

  function designChanged(): void {
    designChanges.current += 1;
    setNotice(null);
    // The report is about the design that was exported.
    setAtsReport(null);
  }

  function change(patch: Partial<ResumeStyle>): void {
    setStyle((prev) => ({ ...prev, ...patch }));
    designChanged();
  }

  async function save(current: ResumeRecord): Promise<void> {
    if (!content) return;
    setRecord(
      await saveResumeVersion(resumeId, {
        version: current.version,
        title: current.title,
        content,
        template_id: templateId,
        confidence: current.confidence,
        change_summary: 'Changed the design',
      }),
    );
  }

  async function run(action: Action): Promise<void> {
    if (!record) return;
    const controller = new AbortController();
    exportAbort.current = controller;
    const { signal } = controller;
    const changesAtStart = designChanges.current;
    setBusy(action);
    setLastAction(action);
    setError(null);
    setNotice(null);
    try {
      // Exports use the saved resume, so the design on screen has to be saved first.
      if (dirty) await save(record);
      if (action === 'save') {
        setNotice('Design saved.');
      } else if (action === 'ats') {
        setAtsReport(null);
        const file = await exportResume(resumeId, 'pdf', signal);
        const report = await getAtsReport(resumeId, file.id, signal);
        if (designChanges.current === changesAtStart) setAtsReport(report);
        else setError('The design changed during the check. Check it again to see its report.');
      } else if (action === 'pdf' || action === 'docx') {
        const file = await exportResume(resumeId, action, signal);
        if (!file.download_url) throw new ResumeApiError('The file is unavailable.', 503);
        startDownload(file.download_url, file.filename);
        const pages = file.page_count;
        setNotice(
          pages === null
            ? `${file.filename} is ready.`
            : `${file.filename} is ready (${String(pages)} ${pages === 1 ? 'page' : 'pages'}).`,
        );
      } else {
        const blob = await downloadResumeText(resumeId, action, signal);
        const url = URL.createObjectURL(blob);
        startDownload(url, `${record.title}.${action === 'text' ? 'txt' : 'json'}`);
        setTimeout(() => {
          URL.revokeObjectURL(url);
        }, 10_000);
        setNotice('Your download has started.');
      }
    } catch (err: unknown) {
      if (signal.aborted) return;
      setError(
        err instanceof ResumeConflictError
          ? 'This resume was changed somewhere else. Reload the page, then choose the design again.'
          : messageOf(err, 'Something went wrong. Please try again.'),
      );
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Link
            href={`/app/resumes/${resumeId}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to editing
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Design &amp; Export
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{record.title}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={busy !== null || !dirty}
          onClick={() => {
            void run('save');
          }}
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          {busy === 'save' ? 'Saving…' : 'Save design'}
        </Button>
      </div>

      {previewError ? <FormMessage tone="error">{previewError}</FormMessage> : null}
      {lastAction === 'save' ? result : null}

      <fieldset>
        <legend className="mb-3 text-base font-semibold text-[var(--color-text)]">Template</legend>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {templates.map((item) => (
            <label
              key={item.id}
              className="relative cursor-pointer overflow-hidden rounded-[var(--radius-md)] border-2 border-[var(--color-border)] bg-[var(--color-surface)] has-checked:border-[var(--color-primary)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--color-focus-ring)]"
            >
              <input
                type="radio"
                name="template"
                className="sr-only"
                checked={item.id === templateId}
                onChange={() => {
                  setTemplateId(item.id);
                  designChanged();
                }}
              />
              <div className="border-b border-[var(--color-border)] bg-white">
                {preview?.pages[item.slug] ? (
                  <ResumePageFrame
                    thumbnail
                    title={`${item.name} thumbnail`}
                    html={preview.pages[item.slug] ?? ''}
                    geometry={preview}
                  />
                ) : (
                  <div className="aspect-[210/297]" />
                )}
              </div>
              <span className="block px-3 py-2 text-sm font-medium text-[var(--color-text)]">
                {item.name}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid items-start gap-6 lg:grid-cols-[280px_1fr]">
        <div className="space-y-6 lg:sticky lg:top-20">
          <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-text)]">Style</h2>
            <fieldset>
              <legend className="mb-2 text-xs font-medium">Accent colour</legend>
              <div className="flex flex-wrap items-center gap-1.5">
                {ACCENT_COLORS.map((color) => (
                  <button
                    key={color.value}
                    type="button"
                    aria-label={color.name}
                    aria-pressed={accent.toLowerCase() === color.value.toLowerCase()}
                    className="h-8 w-8 rounded-full border border-[var(--color-border-strong)] aria-pressed:ring-2 aria-pressed:ring-[var(--color-focus-ring)] aria-pressed:ring-offset-2 aria-pressed:ring-offset-[var(--color-surface)]"
                    style={{ backgroundColor: color.value }}
                    onClick={() => {
                      change({ accentColor: color.value });
                    }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom accent colour"
                  className="h-8 w-10 cursor-pointer rounded border border-[var(--color-border-strong)] bg-transparent"
                  value={accent.toLowerCase()}
                  onChange={(e) => {
                    change({ accentColor: e.target.value });
                  }}
                />
              </div>
              {style.accentColor ? (
                <button
                  type="button"
                  className="mt-2 text-xs font-medium text-[var(--color-primary)] underline"
                  onClick={() => {
                    change({ accentColor: null });
                  }}
                >
                  Use the template&apos;s colour
                </button>
              ) : null}
            </fieldset>
            <SelectField
              label="Fonts"
              value={style.fontPair ?? TEMPLATE_FONTS}
              options={FONT_OPTIONS}
              onChange={(value) => {
                change({
                  fontPair: value === TEMPLATE_FONTS ? null : (value as ResumeStyle['fontPair']),
                });
              }}
            />
            <SelectField
              label="Spacing"
              value={style.density}
              options={[
                { value: 'compact', label: 'Compact' },
                { value: 'comfortable', label: 'Comfortable' },
                { value: 'spacious', label: 'Spacious' },
              ]}
              onChange={(value) => {
                change({ density: value as ResumeStyle['density'] });
              }}
            />
            <SelectField
              label="Page size"
              value={style.pageSize}
              options={[
                { value: 'A4', label: 'A4' },
                { value: 'Letter', label: 'US Letter' },
              ]}
              onChange={(value) => {
                change({ pageSize: value as ResumeStyle['pageSize'] });
              }}
            />
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-text)]">Export</h2>
            {lastAction !== 'save' ? result : null}
            {pageCount > 1 ? (
              <p
                role="status"
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-gold)] bg-[var(--color-gold)]/15 p-3 text-sm text-[var(--color-text)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Your resume runs to about {pageCount} pages. Try compact spacing or shorter
                  content to fit fewer.
                </span>
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              {EXPORTS.map(({ format, label }) => (
                <Button
                  key={format}
                  type="button"
                  size="sm"
                  variant={format === 'pdf' ? 'primary' : 'outline'}
                  disabled={busy !== null}
                  onClick={() => {
                    void run(format);
                  }}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {busy === format ? 'Preparing…' : label}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-full"
              disabled={busy !== null}
              onClick={() => {
                void run('ats');
              }}
            >
              <ScanText className="h-4 w-4" aria-hidden="true" />
              {busy === 'ats' ? 'Reading the PDF…' : 'Check with ATS Lens'}
            </Button>
            {dirty ? (
              <p className="text-xs text-[var(--color-text-secondary)]">
                Exporting or checking also saves this design.
              </p>
            ) : null}
          </section>
        </div>

        <section aria-labelledby="preview-heading" className="min-w-0 space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="preview-heading" className="text-base font-semibold text-[var(--color-text)]">
              Preview
            </h2>
            {page ? (
              <Badge variant="outline">
                {pageCount === 1 ? '1 page' : `About ${String(pageCount)} pages`}
              </Badge>
            ) : null}
          </div>
          <div className={atsReport ? 'grid items-start gap-6 xl:grid-cols-2' : undefined}>
            <div className="mx-auto w-full max-w-[816px] overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] shadow-[var(--shadow-md)]">
              {page ? (
                <ResumePageFrame
                  title="Resume preview"
                  html={page}
                  geometry={preview}
                  onPageCount={setPageCount}
                />
              ) : (
                <p className="py-24 text-center text-sm text-[var(--color-text-secondary)]">
                  Loading preview…
                </p>
              )}
            </div>
            {atsReport ? <AtsLensPanel report={atsReport} /> : null}
          </div>
        </section>
      </div>
    </div>
  );
}
