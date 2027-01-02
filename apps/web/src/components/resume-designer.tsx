'use client';

import * as React from 'react';
import Link from 'next/link';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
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
import { startDownload } from '@/lib/download';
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
  {
    value: '#164534',
    get name() {
      return translate('ResumeDesigner.forest');
    },
  },
  {
    value: '#1D4E89',
    get name() {
      return translate('ResumeDesigner.blue');
    },
  },
  {
    value: '#9A3412',
    get name() {
      return translate('ResumeDesigner.rust');
    },
  },
  {
    value: '#6B21A8',
    get name() {
      return translate('ResumeDesigner.purple');
    },
  },
  {
    value: '#202820',
    get name() {
      return translate('ResumeDesigner.charcoal');
    },
  },
];
// The select component does not allow an empty value.
const TEMPLATE_FONTS = 'template';
const FONT_OPTIONS = [
  {
    value: TEMPLATE_FONTS,
    get label() {
      return translate('ResumeDesigner.templateDefault');
    },
  },
  { value: 'inter', label: 'Inter' },
  { value: 'source-sans', label: 'Source Sans' },
  { value: 'source-serif', label: 'Source Serif' },
  { value: 'lora-source-sans', label: 'Lora + Source Sans' },
];
const EXPORTS = [
  { format: 'pdf', label: 'PDF' },
  { format: 'docx', label: 'DOCX' },
  {
    format: 'text',
    get label() {
      return translate('ResumeDesigner.plainText');
    },
  },
  { format: 'json', label: 'JSON' },
] as const;
type ExportFormat = (typeof EXPORTS)[number]['format'];
type Action = 'save' | 'ats' | ExportFormat;

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ResumeApiError ? err.message : fallback;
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
  const translate = useTranslations('ResumeDesigner');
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
        if (active) setLoadError(messageOf(err, translate('unableToLoadThisResume')));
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
            setPreviewError(messageOf(err, translate('thePreviewCouldNotBeUpdated')));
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
          {translate('backToResumes')}
        </Link>
      </section>
    );
  }

  if (!record || !content) {
    return (
      <p className="py-12 text-center text-sm text-[var(--color-text-secondary)]">
        {translate('loadingDesignOptions')}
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
        change_summary: translate('changedTheDesign'),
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
        setNotice(translate('designSaved'));
      } else if (action === 'ats') {
        setAtsReport(null);
        const file = await exportResume(resumeId, 'pdf', signal);
        const report = await getAtsReport(resumeId, file.id, signal);
        if (designChanges.current === changesAtStart) setAtsReport(report);
        else setError(translate('theDesignChangedDuringTheCheck'));
      } else if (action === 'pdf' || action === 'docx') {
        const file = await exportResume(resumeId, action, signal);
        if (!file.download_url) throw new ResumeApiError(translate('theFileIsUnavailable'), 503);
        startDownload(file.download_url, file.filename);
        const pages = file.page_count;
        setNotice(
          pages === null
            ? translate('filenameIsReady', { filename: file.filename })
            : translate('filenameIsReadyPagesPages', { filename: file.filename, pages }),
        );
      } else {
        const blob = await downloadResumeText(resumeId, action, signal);
        const url = URL.createObjectURL(blob);
        startDownload(url, `${record.title}.${action === 'text' ? 'txt' : 'json'}`);
        setTimeout(() => {
          URL.revokeObjectURL(url);
        }, 10_000);
        setNotice(translate('yourDownloadHasStarted'));
      }
    } catch (err: unknown) {
      if (signal.aborted) return;
      setError(
        err instanceof ResumeConflictError
          ? translate('thisResumeWasChangedSomewhereElse')
          : messageOf(err, translate('somethingWentWrongPleaseTryAgain')),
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
            {translate('backToEditing')}
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            {translate('designExport')}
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
          {busy === 'save' ? translate('saving') : translate('saveDesign')}
        </Button>
      </div>

      {previewError ? <FormMessage tone="error">{previewError}</FormMessage> : null}
      {lastAction === 'save' ? result : null}

      <fieldset>
        <legend className="mb-3 text-base font-semibold text-[var(--color-text)]">
          {translate('template')}
        </legend>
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
                    title={translate('thumbnail', { name: item.name })}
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
            <h2 className="text-base font-semibold text-[var(--color-text)]">
              {translate('style')}
            </h2>
            <fieldset>
              <legend className="mb-2 text-xs font-medium">{translate('accentColour')}</legend>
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
                  aria-label={translate('customAccentColour')}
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
                  {translate('useTheTemplatesColour')}
                </button>
              ) : null}
            </fieldset>
            <SelectField
              label={translate('fonts')}
              value={style.fontPair ?? TEMPLATE_FONTS}
              options={FONT_OPTIONS}
              onChange={(value) => {
                change({
                  fontPair: value === TEMPLATE_FONTS ? null : (value as ResumeStyle['fontPair']),
                });
              }}
            />
            <SelectField
              label={translate('spacing')}
              value={style.density}
              options={[
                { value: 'compact', label: translate('compact') },
                { value: 'comfortable', label: translate('comfortable') },
                { value: 'spacious', label: translate('spacious') },
              ]}
              onChange={(value) => {
                change({ density: value as ResumeStyle['density'] });
              }}
            />
            <SelectField
              label={translate('pageSize')}
              value={style.pageSize}
              options={[
                { value: 'A4', label: 'A4' },
                // The name of the size in the API.
                { value: 'Letter', label: translate('usLetter') },
              ]}
              onChange={(value) => {
                change({ pageSize: value as ResumeStyle['pageSize'] });
              }}
            />
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-text)]">
              {translate('export')}
            </h2>
            {lastAction !== 'save' ? result : null}
            {pageCount > 1 ? (
              <p
                role="status"
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-gold)] bg-[var(--color-gold)]/15 p-3 text-sm text-[var(--color-text)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{translate('yourResumeRunsToAboutPagecount', { pageCount })}</span>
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
                  {busy === format ? translate('preparing') : label}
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
              {busy === 'ats' ? translate('readingThePdf') : translate('checkWithAtsLens')}
            </Button>
            {dirty ? (
              <p className="text-xs text-[var(--color-text-secondary)]">
                {translate('exportingOrCheckingAlsoSavesThis')}
              </p>
            ) : null}
          </section>
        </div>

        <section aria-labelledby="preview-heading" className="min-w-0 space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="preview-heading" className="text-base font-semibold text-[var(--color-text)]">
              {translate('preview')}
            </h2>
            {page ? (
              <Badge variant="outline">
                {pageCount === 1
                  ? translate('n1Page')
                  : translate('aboutPagecountPages', { pageCount })}
              </Badge>
            ) : null}
          </div>
          <div className={atsReport ? 'grid items-start gap-6 xl:grid-cols-2' : undefined}>
            <div className="mx-auto w-full max-w-[816px] overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] shadow-[var(--shadow-md)]">
              {page ? (
                <ResumePageFrame
                  title={translate('resumePreview')}
                  html={page}
                  geometry={preview}
                  onPageCount={setPageCount}
                />
              ) : (
                <p className="py-24 text-center text-sm text-[var(--color-text-secondary)]">
                  {translate('loadingPreview')}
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
