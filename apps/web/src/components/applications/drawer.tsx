'use client';

import * as React from 'react';
import Link from 'next/link';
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
  return (
    <Section title="Job">
      {item.job_posting_id === null ? (
        <p className="text-sm text-[var(--color-text-secondary)]">
          The saved job was deleted. Its title and company are kept here.
        </p>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {item.job_location ? (
            <span className="w-full text-[var(--color-text-secondary)]">{item.job_location}</span>
          ) : null}
          {item.job_url ? (
            <a href={item.job_url} target="_blank" rel="noreferrer" className={LINK}>
              Open job posting
            </a>
          ) : null}
          <Link href={`/app/jobs/${item.job_posting_id}/interview`} className={LINK}>
            Interview prep
          </Link>
        </div>
      )}
    </Section>
  );
}

function ResumeSection({ item }: { item: ApplicationDetail }): React.ReactElement | null {
  if (!item.resume) return null;
  const { resume_id: resumeId, title, version } = item.resume;
  return (
    <Section title={item.applied_at ? 'Resume you sent' : 'Resume to send'}>
      <p className="text-sm text-[var(--color-text)] [overflow-wrap:anywhere]">
        {title}, version {version}
      </p>
      {resumeId ? (
        <Link href={`/app/resumes/${resumeId}`} className={`${LINK} text-sm`}>
          Open resume
        </Link>
      ) : (
        <p className="text-xs text-[var(--color-text-secondary)]">This resume was deleted.</p>
      )}
    </Section>
  );
}

function LetterSection({ item }: { item: ApplicationDetail }): React.ReactElement {
  return (
    <Section title="Cover letter">
      {item.letter ? (
        <>
          <p className="mb-2 text-xs text-[var(--color-text-secondary)]">
            {item.letter.source === 'snapshot'
              ? 'As it was when you applied. Later changes to the letter are not shown.'
              : 'The current letter. A copy is kept when you apply.'}
          </p>
          <div
            role="region"
            aria-label="Cover letter text"
            tabIndex={0}
            className="max-h-64 overflow-y-auto whitespace-pre-line rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-sm text-[var(--color-text)] [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
          >
            {item.letter.text}
          </div>
        </>
      ) : (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {item.applied_at
            ? 'There was no cover letter when you applied.'
            : 'There is no cover letter for this job yet.'}
        </p>
      )}
      {item.job_posting_id ? (
        <Link
          href={`/app/jobs/${item.job_posting_id}/letters`}
          className={`${LINK} mt-2 inline-block text-sm`}
        >
          Open letters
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
      title: 'Discard your changes?',
      description: 'You changed this application, but did not save it.',
      action: 'Discard changes',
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
                {item?.job_title ?? 'Application'}
              </SheetTitle>
              <SheetDescription className="text-sm text-[var(--color-text-secondary)]">
                {item
                  ? (item.job_company ?? 'Application details')
                  : gone
                    ? 'This application does not exist. It may have been deleted.'
                    : 'Application details'}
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
                <Section title="Contacts">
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
                        title: `Delete ${contact.name}?`,
                        description: 'This contact will be removed from the application.',
                        action: 'Delete contact',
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
                <Section title="Notes">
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
                        title: 'Delete this note?',
                        description: 'This cannot be undone.',
                        action: 'Delete note',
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
                    Delete application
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
                  Try again
                </Button>
              </div>
            ) : (
              <div role="status" className="space-y-4">
                <span className="sr-only">Loading application…</span>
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
