'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Sheet, SheetContent, SheetDescription, SheetTitle, Skeleton } from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import {
  deleteContact,
  deleteNote,
  getApplication,
  saveContact,
  saveNote,
  type ApplicationChange,
  type ApplicationDetail,
} from '@/lib/applications-api';
import { ResumeApiError } from '@/lib/resumes-api';
import { ConfirmDialog, type Confirmation } from './confirm-dialog';
import { DetailsForm } from './details-form';
import { Contacts, Notes } from './people-and-notes';

const LINK =
  'font-medium text-[var(--color-primary)] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]';

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className="border-t border-[var(--color-border)] pt-5">
      <h3 id={id} className="mb-3 text-sm font-semibold text-[var(--color-text)]">
        {title}
      </h3>
      {children}
    </section>
  );
}

function JobSection({ item }: { item: ApplicationDetail }): React.ReactElement {
  const t = useTranslations('ApplicationsDrawer');
  return (
    <Section title={t('job')}>
      {item.job_posting_id === null ? (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {t('theSavedJobWasDeletedIts')}
        </p>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {item.job_location ? (
            <span className="w-full text-[var(--color-text-secondary)]">{item.job_location}</span>
          ) : null}
          {item.job_url ? (
            <a href={item.job_url} target="_blank" rel="noreferrer" className={LINK}>
              {t('openJobPosting')}
            </a>
          ) : null}
          <Link href={`/app/jobs/${item.job_posting_id}/interview`} className={LINK}>
            {t('interviewPrep')}
          </Link>
        </div>
      )}
    </Section>
  );
}

function ResumeSection({ item }: { item: ApplicationDetail }): React.ReactElement | null {
  const t = useTranslations('ApplicationsDrawer');
  if (!item.resume) return null;
  const { resume_id: resumeId, title, version } = item.resume;
  return (
    <Section title={item.applied_at ? t('resumeYouSent') : t('resumeToSend')}>
      <p className="text-sm text-[var(--color-text)] [overflow-wrap:anywhere]">
        {t('titleVersionVersion', { title, version })}
      </p>
      {resumeId ? (
        <Link href={`/app/resumes/${resumeId}`} className={`${LINK} text-sm`}>
          {t('openResume')}
        </Link>
      ) : (
        <p className="text-xs text-[var(--color-text-secondary)]">{t('thisResumeWasDeleted')}</p>
      )}
    </Section>
  );
}

function LetterSection({ item }: { item: ApplicationDetail }): React.ReactElement {
  const t = useTranslations('ApplicationsDrawer');
  return (
    <Section title={t('coverLetter')}>
      {item.letter ? (
        <>
          <p className="mb-2 text-xs text-[var(--color-text-secondary)]">
            {item.letter.source === 'snapshot'
              ? t('asItWasWhenYouApplied')
              : t('theCurrentLetterACopyIs')}
          </p>
          <div
            role="region"
            aria-label={t('coverLetterText')}
            tabIndex={0}
            className="max-h-64 overflow-y-auto whitespace-pre-line rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-sm text-[var(--color-text)] [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
          >
            {item.letter.text}
          </div>
        </>
      ) : (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {item.applied_at ? t('thereWasNoCoverLetterWhen') : t('thereIsNoCoverLetterFor')}
        </p>
      )}
      {item.job_posting_id ? (
        <Link
          href={`/app/jobs/${item.job_posting_id}/letters`}
          className={`${LINK} mt-2 inline-block text-sm`}
        >
          {t('openLetters')}
        </Link>
      ) : null}
    </Section>
  );
}

export function ApplicationDrawer({
  applicationId,
  timeZone,
  onClose,
  onSave,
  onDelete,
}: {
  applicationId: string | null;
  timeZone: string;
  onClose: () => void;
  onSave: (item: ApplicationDetail, change: ApplicationChange) => Promise<void>;
  onDelete: (item: ApplicationDetail) => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsDrawer');
  const client = useQueryClient();
  const [confirmation, setConfirmation] = React.useState<Confirmation | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const queryKey = ['application', applicationId];
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => getApplication(applicationId ?? ''),
    enabled: applicationId !== null,
  });
  const gone = error instanceof ResumeApiError && [404, 422].includes(error.status);
  const item = applicationId !== null && !gone ? data : undefined;

  function patch(change: (current: ApplicationDetail) => Partial<ApplicationDetail>): void {
    client.setQueryData<ApplicationDetail>(queryKey, (current) =>
      current ? { ...current, ...change(current) } : current,
    );
  }

  function handleClose(): void {
    if (!dirty) {
      onClose();
      return;
    }
    setConfirmation({
      title: t('discardYourChanges'),
      description: t('youChangedThisApplicationButDid'),
      action: t('discardChanges'),
      run: () => {
        setDirty(false);
        onClose();
        return Promise.resolve();
      },
    });
  }

  return (
    <>
      <Sheet
        open={applicationId !== null}
        onOpenChange={(open) => {
          if (!open) handleClose();
        }}
      >
        <SheetContent
          side="right"
          className="w-full max-w-full overflow-y-auto sm:w-[34rem] sm:max-w-[90vw]"
        >
          <div className="space-y-5">
            <div className="pr-8 [overflow-wrap:anywhere]">
              <SheetTitle className="text-lg font-semibold">
                {item?.job_title ?? t('application')}
              </SheetTitle>
              <SheetDescription className="text-sm text-[var(--color-text-secondary)]">
                {item
                  ? (item.job_company ?? t('applicationDetails'))
                  : gone
                    ? t('thisApplicationDoesNotExistIt')
                    : t('applicationDetails')}
              </SheetDescription>
            </div>
            {item ? (
              <>
                <DetailsForm
                  key={item.id}
                  item={item}
                  timeZone={timeZone}
                  onDirtyChange={setDirty}
                  onSave={(change) => onSave(item, change)}
                />
                <JobSection item={item} />
                <ResumeSection item={item} />
                <LetterSection item={item} />
                <Section title={t('contacts')}>
                  <Contacts
                    contacts={item.contacts}
                    onSave={async (input, id) => {
                      const saved = await saveContact(item.id, input, id);
                      patch(({ contacts }) => ({
                        contacts: id
                          ? contacts.map((contact) => (contact.id === id ? saved : contact))
                          : [...contacts, saved],
                      }));
                    }}
                    onDelete={(contact) => {
                      setConfirmation({
                        title: t('deleteName', { name: contact.name }),
                        description: t('thisContactWillBeRemovedFrom'),
                        action: t('deleteContact'),
                        run: async () => {
                          await deleteContact(contact.id);
                          patch(({ contacts }) => ({
                            contacts: contacts.filter(({ id }) => id !== contact.id),
                          }));
                        },
                      });
                    }}
                  />
                </Section>
                <Section title={t('notes')}>
                  <Notes
                    notes={item.notes}
                    onSave={async (body, id) => {
                      const saved = await saveNote(item.id, body, id);
                      patch(({ notes }) => ({
                        notes: id
                          ? notes.map((note) => (note.id === id ? saved : note))
                          : [saved, ...notes],
                      }));
                    }}
                    onDelete={(note) => {
                      setConfirmation({
                        title: t('deleteThisNote'),
                        description: t('thisCannotBeUndone'),
                        action: t('deleteNote'),
                        run: async () => {
                          await deleteNote(note.id);
                          patch(({ notes }) => ({
                            notes: notes.filter(({ id }) => id !== note.id),
                          }));
                        },
                      });
                    }}
                  />
                </Section>
                <div className="border-t border-[var(--color-border)] pt-5">
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      onDelete(item);
                    }}
                  >
                    {t('deleteApplication')}
                  </Button>
                </div>
              </>
            ) : gone ? null : error ? (
              <div className="space-y-3">
                <FormMessage tone="error">{error.message}</FormMessage>
                <Button
                  size="sm"
                  variant="outline"
                  loading={isFetching}
                  onClick={() => void refetch()}
                >
                  {t('tryAgain')}
                </Button>
              </div>
            ) : (
              <div role="status" className="space-y-4">
                <span className="sr-only">{t('loadingApplication')}</span>
                <Skeleton className="h-11" />
                <Skeleton className="h-11" />
                <Skeleton className="h-32" />
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        confirmation={confirmation}
        onClose={() => {
          setConfirmation(null);
        }}
      />
    </>
  );
}
