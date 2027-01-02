'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, FileText, RefreshCw } from 'lucide-react';
import { Button } from '@resumeai/ui';

import { ResumePageFrame } from '@/components/resume-page-frame';
import { readOfflineResumes, type OfflineLibrary } from '@/lib/offline-resumes';
import { THUMBNAIL_GEOMETRY } from '@/lib/resumes-api';
import { safeReturnPath } from '@/lib/return-path';

import { useOnline } from './use-online';

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** The saved resumes, which can be read without a connection but not changed. */
export function OfflineLibraryView(): React.ReactElement {
  const t = useTranslations('OfflineOfflineLibrary');
  const online = useOnline();
  const [library, setLibrary] = React.useState<OfflineLibrary | null | undefined>();
  const [openId, setOpenId] = React.useState<string | null>(null);
  const heading = React.useRef<HTMLHeadingElement>(null);
  const lastButton = React.useRef<string | null>(null);

  React.useEffect(() => {
    void readOfflineResumes().then(setLibrary);
  }, []);

  const open = library?.resumes.find((resume) => resume.id === openId);

  React.useEffect(() => {
    if (open) heading.current?.focus();
    else if (lastButton.current) document.getElementById(lastButton.current)?.focus();
  }, [open]);

  function tryAgain(): void {
    const from = new URLSearchParams(window.location.search).get('from');
    if (from) window.location.assign(safeReturnPath(from));
    else window.location.reload();
  }

  if (open) {
    return (
      <section aria-labelledby="offline-resume" className="w-full max-w-3xl text-left">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setOpenId(null);
          }}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('back')}
        </Button>
        <h2
          ref={heading}
          id="offline-resume"
          tabIndex={-1}
          className="mt-4 text-xl font-semibold break-words text-[var(--color-text)] focus:outline-none"
        >
          {open.title}
        </h2>
        <p className="mt-1 mb-4 text-sm text-[var(--color-text-secondary)]">
          {t('readOnly', { time: formatTime(open.updated_at) })}
        </p>
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)]">
          <ResumePageFrame html={open.html} title={open.title} geometry={THUMBNAIL_GEOMETRY} />
        </div>
      </section>
    );
  }

  return (
    <div className="w-full max-w-2xl space-y-6 text-left">
      <div className="flex flex-wrap justify-center gap-3">
        <Button type="button" onClick={tryAgain}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t('tryAgain')}
        </Button>
      </div>
      <p role="status" className="text-center text-sm text-[var(--color-text-secondary)]">
        {online ? t('backOnline') : ''}
      </p>

      <section
        aria-labelledby="offline-saved"
        className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
      >
        <h2 id="offline-saved" className="text-base font-semibold text-[var(--color-text)]">
          {t('savedResumes')}
        </h2>
        {library === undefined ? null : !library || library.resumes.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{t('nothingSaved')}</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              {t('savedAt', { time: formatTime(library.savedAt) })}
            </p>
            <ul className="mt-3 divide-y divide-[var(--color-border)]">
              {library.resumes.map((resume) => (
                <li key={resume.id}>
                  <button
                    type="button"
                    id={`offline-${resume.id}`}
                    onClick={() => {
                      lastButton.current = `offline-${resume.id}`;
                      setOpenId(resume.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-[var(--radius-sm)] py-3 text-left text-sm font-medium text-[var(--color-text)] hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]"
                  >
                    <FileText
                      className="h-4 w-4 shrink-0 text-[var(--color-primary)]"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">{resume.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="offline-needs" className="px-1">
        <h2 id="offline-needs" className="text-base font-semibold text-[var(--color-text)]">
          {t('needsConnection')}
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--color-text-secondary)]">
          <li>{t('needsEditing')}</li>
          <li>{t('needsAi')}</li>
          <li>{t('needsFiles')}</li>
          <li>{t('needsTracker')}</li>
        </ul>
      </section>
    </div>
  );
}
