'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Copy,
  FilePlus2,
  FileText,
  GitBranch,
  Palette,
  Pencil,
  Search,
  Share2,
  Trash2,
  Undo2,
  UploadCloud,
} from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Toast,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '@resumeai/ui';

import { SampleResumeButton } from '@/components/onboarding/sample-resume-button';
import { Tip } from '@/components/onboarding/tip';
import { AiUsageNote, useAiUsage } from '@/components/ai-usage';
import { ResumePageFrame } from '@/components/resume-page-frame';
import { ShareDialog, type ShareTarget } from '@/components/versions/share-dialog';
import {
  createBlankResume,
  deleteResume,
  duplicateResume,
  importResumeFile,
  importResumeText,
  listResumes,
  THUMBNAIL_GEOMETRY,
  renameResume,
  restoreResume,
  ResumeApiError,
  storeImportPrivacy,
  storeImportWarnings,
  type ResumeSummary,
} from '@/lib/resumes-api';
import { listShareLinks } from '@/lib/share-links-api';

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ResumesPage(): React.ReactElement {
  const t = useTranslations('PageAppResumes');
  const router = useRouter();
  const [resumes, setResumes] = React.useState<ResumeSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [pastedText, setPastedText] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [renameTarget, setRenameTarget] = React.useState<ResumeSummary | null>(null);
  const [renameValue, setRenameValue] = React.useState('');
  const [deletedToast, setDeletedToast] = React.useState<ResumeSummary | null>(null);
  const [relinked, setRelinked] = React.useState<{ item: ResumeSummary; count: number } | null>(
    null,
  );
  const [shareTarget, setShareTarget] = React.useState<ShareTarget | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const { usage } = useAiUsage();

  async function refresh(): Promise<void> {
    setLoading(true);
    try {
      const items = await listResumes();
      setResumes(items);
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('unableToLoadResumes'));
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    void refresh();
  }, []);

  async function handleStartBlank(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const created = await createBlankResume(title.trim() || t('untitledResume'));
      router.push(`/app/resumes/${created.id}`);
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('couldNotCreateBlankResume'));
      setBusy(false);
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const result = await importResumeFile(file, title);
      if (result.resume) {
        storeImportWarnings(result.resume.id, result.warnings);
        storeImportPrivacy(result.resume.id, result.privacy);
        router.push(`/app/resumes/${result.resume.id}`);
      }
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('importFailedPleaseTryAgain'));
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  }

  async function handlePasteImport(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (!pastedText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await importResumeText(pastedText, title);
      if (result.resume) {
        storeImportWarnings(result.resume.id, result.warnings);
        storeImportPrivacy(result.resume.id, result.privacy);
        router.push(`/app/resumes/${result.resume.id}`);
      }
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('importFailedPleaseTryAgain'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item: ResumeSummary): Promise<void> {
    setError(null);
    try {
      await deleteResume(item.id);
      setResumes((prev) => prev.filter((r) => r.id !== item.id));
      setDeletedToast(item);
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('couldNotDeleteResume'));
    }
  }

  async function handleUndoDelete(): Promise<void> {
    if (!deletedToast) return;
    const target = deletedToast;
    setDeletedToast(null);
    try {
      await restoreResume(target.id);
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('couldNotRestoreResume'));
      return;
    }
    // Restoring also makes the public links of the resume work again, which its owner must know.
    const links = await listShareLinks(target.id).catch(() => []);
    const count = links.filter((link) => !link.is_expired).length;
    if (count > 0) setRelinked({ item: target, count });
  }

  async function handleDuplicate(id: string): Promise<void> {
    setError(null);
    try {
      await duplicateResume(id);
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('couldNotDuplicateResume'));
    }
  }

  async function handleRenameSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    setError(null);
    try {
      const updated = await renameResume(renameTarget.id, renameValue.trim());
      setResumes((prev) =>
        prev.map((r) =>
          r.id === updated.id
            ? {
                ...r,
                title: updated.title,
                version: updated.version,
                updated_at: updated.updated_at,
              }
            : r,
        ),
      );
      setRenameTarget(null);
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : t('couldNotRenameResume'));
    }
  }

  const filtered = resumes.filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <ToastProvider>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
              {t('resumes')}
            </h1>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              {t('importAPdfScannedPdfDocx')}
            </p>
            <AiUsageNote usage={usage} whenEmpty={t('importsStillWorkButWithoutAi')} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/app/resumes/tree">
                <GitBranch className="h-4 w-4" aria-hidden="true" />
                {t('versionTree')}
              </Link>
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                void handleStartBlank();
              }}
              className="gap-2"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              {t('startBlank')}
            </Button>
          </div>
        </div>

        <Tip id="resumes" />

        {error ? (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger)]"
          >
            {error}
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">
              {t('uploadResumeFile')}
            </h2>
            <div className="space-y-4">
              <Input
                aria-label={t('optionalDocumentTitle')}
                placeholder={t('optionalDocumentTitle')}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                }}
              />
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-md)] border-2 border-dashed border-[var(--color-border)] bg-[var(--color-surface-2)] px-6 py-8 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus-ring)] hover:border-[var(--color-primary)]">
                <UploadCloud
                  className="mb-2 h-7 w-7 text-[var(--color-primary)]"
                  aria-hidden="true"
                />
                <span className="text-sm font-medium text-[var(--color-text)]">
                  {busy ? t('importing') : t('choosePdfDocxLinkedinZipOr')}
                </span>
                <span className="mt-1 text-xs text-[var(--color-text-secondary)]">
                  {t('parsedFieldsOpenSideBySide')}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.zip,.txt"
                  disabled={busy}
                  className="sr-only"
                  onChange={(e) => {
                    void handleFileChange(e);
                  }}
                />
              </label>
            </div>
          </section>

          <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <h2 className="mb-4 text-base font-semibold text-[var(--color-text)]">
              {t('pasteResumeText')}
            </h2>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                void handlePasteImport(e);
              }}
            >
              <textarea
                rows={5}
                aria-label={t('pasteYourResumeTextHere')}
                placeholder={t('pasteYourResumeTextHere')}
                className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-text)]"
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                }}
              />
              <Button type="submit" variant="outline" disabled={busy || !pastedText.trim()}>
                {busy ? t('structuring') : t('parseReviewText')}
              </Button>
            </form>
          </section>
        </div>

        <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--color-text)]">{t('yourResumes')}</h2>
            {resumes.length > 0 ? (
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
                <Input
                  aria-label={t('searchResumes')}
                  placeholder={t('searchResumes2')}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                  }}
                  className="pl-9"
                />
              </div>
            ) : null}
          </div>

          {loading ? (
            <p className="text-sm text-[var(--color-text-secondary)]">{t('loading')}</p>
          ) : resumes.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-8 w-8" aria-hidden="true" />}
              title={t('noResumesYet')}
              description={t('importAnExistingResumeOrStart')}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <UploadCloud className="h-4 w-4" aria-hidden="true" />
                    {t('importResume')}
                  </Button>
                  <SampleResumeButton />
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void handleStartBlank();
                    }}
                  >
                    <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                    {t('startBlank')}
                  </Button>
                </div>
              }
            />
          ) : filtered.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--color-text-secondary)]">
              {t('noResumesMatchQuery', { query })}
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]"
                >
                  <Link
                    href={`/app/resumes/${item.id}`}
                    // The title below is the same link, so this one is only for pointers.
                    aria-hidden="true"
                    tabIndex={-1}
                    className="block border-b border-[var(--color-border)] bg-white"
                  >
                    {item.preview_html ? (
                      <ResumePageFrame
                        thumbnail
                        title={t('thumbnail', { title: item.title })}
                        html={item.preview_html}
                        geometry={THUMBNAIL_GEOMETRY}
                      />
                    ) : (
                      <div className="flex aspect-[210/297] items-center justify-center bg-[var(--color-surface-muted)]">
                        <FileText className="h-8 w-8 text-[var(--color-text-secondary)]" />
                      </div>
                    )}
                  </Link>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div>
                      <Link
                        href={`/app/resumes/${item.id}`}
                        className="line-clamp-1 text-sm font-semibold text-[var(--color-text)] hover:text-[var(--color-primary)]"
                      >
                        {item.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                        <Badge variant="outline">v{item.version}</Badge>
                        <span>
                          {t('editedUpdatedat', { updatedAt: formatUpdatedAt(item.updated_at) })}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[var(--color-border)] pt-2">
                      <div className="flex items-center gap-1">
                        <Button asChild size="sm" variant="ghost">
                          <Link
                            href={`/app/resumes/${item.id}/design`}
                            aria-label={t('designTitle', { title: item.title })}
                          >
                            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={t('renameTitle', { title: item.title })}
                          onClick={() => {
                            setRenameTarget(item);
                            setRenameValue(item.title);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={t('duplicateTitle', { title: item.title })}
                          onClick={() => {
                            void handleDuplicate(item.id);
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={t('shareTitle', { title: item.title })}
                          onClick={() => {
                            setShareTarget(item);
                          }}
                        >
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={t('deleteTitle', { title: item.title })}
                        className="text-[var(--color-text-secondary)] hover:text-[var(--color-danger)]"
                        onClick={() => {
                          void handleDelete(item);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <ShareDialog
          target={shareTarget}
          onClose={() => {
            setShareTarget(null);
          }}
        />

        {/* Rename Dialog */}
        <Dialog
          open={renameTarget !== null}
          onOpenChange={(open) => {
            if (!open) setRenameTarget(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('renameResume')}</DialogTitle>
              <DialogDescription>{t('enterANewTitleForThis')}</DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                void handleRenameSubmit(e);
              }}
              className="space-y-4"
            >
              <Input
                aria-label={t('newResumeTitle')}
                value={renameValue}
                onChange={(e) => {
                  setRenameValue(e.target.value);
                }}
                autoFocus
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setRenameTarget(null);
                  }}
                >
                  {t('cancel')}
                </Button>
                <Button type="submit" disabled={!renameValue.trim()}>
                  {t('saveTitle')}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Delete Undo Toast */}
        <Toast
          open={deletedToast !== null}
          onOpenChange={(open) => {
            if (!open) setDeletedToast(null);
          }}
          duration={8000}
        >
          <div className="flex flex-1 items-center justify-between gap-3">
            <div>
              <ToastTitle>{t('resumeDeleted')}</ToastTitle>
              <ToastDescription>
                {deletedToast
                  ? t('titleWasRemovedFromYourLibrary', { title: deletedToast.title })
                  : ''}
              </ToastDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                void handleUndoDelete();
              }}
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('undo')}
            </Button>
          </div>
        </Toast>
        <Toast
          open={relinked !== null}
          onOpenChange={(open) => {
            if (!open) setRelinked(null);
          }}
          duration={15000}
        >
          <div className="flex flex-1 items-center justify-between gap-3">
            <div>
              <ToastTitle>{t('resumeRestored')}</ToastTitle>
              <ToastDescription>
                {relinked?.count === 1
                  ? t('itsPublicLinkWorksAgain')
                  : t('itsCountPublicLinksWorkAgain', { count: relinked?.count ?? 0 })}
              </ToastDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (relinked) setShareTarget({ id: relinked.item.id, title: relinked.item.title });
                setRelinked(null);
              }}
            >
              {t('manageLinks')}
            </Button>
          </div>
        </Toast>
        <ToastViewport />
      </div>
    </ToastProvider>
  );
}
