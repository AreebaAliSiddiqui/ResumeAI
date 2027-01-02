'use client';

import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, Input, Textarea } from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import {
  APPLICATION_LIMITS,
  type Contact,
  type ContactInput,
  type Note,
} from '@/lib/applications-api';

const NEW = 'new';
const LINK =
  'text-[var(--color-primary)] underline underline-offset-2 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]';
const FIELDS: {
  key: keyof ContactInput;
  label: string;
  type: string;
  max: number;
}[] = [
  {
    key: 'name',
    get label() {
      return translate('ApplicationsPeopleAndNotes.name');
    },
    type: 'text',
    max: APPLICATION_LIMITS.shortText,
  },
  {
    key: 'role',
    get label() {
      return translate('ApplicationsPeopleAndNotes.role');
    },
    type: 'text',
    max: APPLICATION_LIMITS.shortText,
  },
  {
    key: 'email',
    get label() {
      return translate('ApplicationsPeopleAndNotes.email');
    },
    type: 'email',
    max: APPLICATION_LIMITS.email,
  },
  {
    key: 'phone',
    get label() {
      return translate('ApplicationsPeopleAndNotes.phone');
    },
    type: 'tel',
    max: APPLICATION_LIMITS.phone,
  },
  {
    key: 'url',
    get label() {
      return translate('ApplicationsPeopleAndNotes.link');
    },
    type: 'url',
    max: APPLICATION_LIMITS.url,
  },
];

/** Runs a save, and shows why it failed. */
function useSave(): {
  saving: boolean;
  error: string | null;
  setError: (error: string | null) => void;
  save: (run: () => Promise<void>) => Promise<void>;
} {
  const t = useTranslations('ApplicationsPeopleAndNotes');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  async function save(run: () => Promise<void>): Promise<void> {
    setSaving(true);
    setError(null);
    try {
      await run();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('couldNotSavePleaseTryAgain'));
    } finally {
      setSaving(false);
    }
  }
  return { saving, error, setError, save };
}

function ContactForm({
  contact,
  onSave,
  onCancel,
}: {
  contact: Contact | null;
  onSave: (input: ContactInput) => Promise<void>;
  onCancel: () => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsPeopleAndNotes');
  const [values, setValues] = React.useState<Record<keyof ContactInput, string>>({
    name: contact?.name ?? '',
    role: contact?.role ?? '',
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    url: contact?.url ?? '',
  });
  const { saving, error, setError, save } = useSave();
  const id = React.useId();

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    const text = (key: keyof ContactInput): string => values[key].trim();
    if (!text('name')) {
      setError(t('enterAName'));
    } else if (text('email') && !/^[^\s@]+@[^\s@]+$/.test(text('email'))) {
      setError(t('enterAValidEmailAddress'));
    } else if (text('url') && !/^https?:\/\/[^\s/]/i.test(text('url'))) {
      setError(t('enterALinkThatStartsWith'));
    } else {
      void save(() =>
        onSave({
          name: text('name'),
          role: text('role') || null,
          email: text('email') || null,
          phone: text('phone') || null,
          url: text('url') || null,
        }),
      );
    }
  }

  return (
    <form noValidate className="space-y-3" onSubmit={handleSubmit}>
      <div className="grid gap-3 sm:grid-cols-2">
        {FIELDS.map(({ key, label, type, max }, index) => (
          <div key={key}>
            <label
              htmlFor={`${id}-${key}`}
              className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]"
            >
              {label}
            </label>
            <Input
              id={`${id}-${key}`}
              type={type}
              maxLength={max}
              autoFocus={index === 0}
              value={values[key]}
              onChange={(event) => {
                setValues({ ...values, [key]: event.target.value });
              }}
            />
          </div>
        ))}
      </div>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving}>
          {t('saveContact')}
        </Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}

function RowActions({
  name,
  onEdit,
  onDelete,
}: {
  name: string;
  onEdit: () => void;
  onDelete: () => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsPeopleAndNotes');
  return (
    <div className="flex shrink-0">
      <Button size="icon" variant="ghost" aria-label={t('editName', { name })} onClick={onEdit}>
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button size="icon" variant="ghost" aria-label={t('deleteName', { name })} onClick={onDelete}>
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

export function Contacts({
  contacts,
  onSave,
  onDelete,
}: {
  contacts: Contact[];
  onSave: (input: ContactInput, id?: string) => Promise<void>;
  onDelete: (contact: Contact) => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsPeopleAndNotes');
  const [editing, setEditing] = React.useState<string | null>(null);
  const addButton = React.useRef<HTMLButtonElement>(null);

  function close(): void {
    setEditing(null);
    // The form had the focus, and is gone now.
    window.setTimeout(() => addButton.current?.focus());
  }

  return (
    <div className="space-y-3">
      {contacts.length === 0 && editing === null ? (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {t('noContactsYetAddARecruiter')}
        </p>
      ) : null}
      <ul className="space-y-3">
        {contacts.map((contact) => (
          <li key={contact.id}>
            {editing === contact.id ? (
              <ContactForm
                contact={contact}
                onCancel={close}
                onSave={async (input) => {
                  await onSave(input, contact.id);
                  close();
                }}
              />
            ) : (
              <div className="flex items-start justify-between gap-2 text-sm">
                <div className="min-w-0 text-[var(--color-text)] [overflow-wrap:anywhere]">
                  <p className="font-semibold">{contact.name}</p>
                  {contact.role ? (
                    <p className="text-[var(--color-text-secondary)]">{contact.role}</p>
                  ) : null}
                  {contact.email ? (
                    <p>
                      <a href={`mailto:${encodeURIComponent(contact.email)}`} className={LINK}>
                        {contact.email}
                      </a>
                    </p>
                  ) : null}
                  {contact.phone ? <p>{contact.phone}</p> : null}
                  {contact.url ? (
                    <p>
                      <a href={contact.url} target="_blank" rel="noreferrer" className={LINK}>
                        {contact.url}
                      </a>
                    </p>
                  ) : null}
                </div>
                <RowActions
                  name={contact.name}
                  onEdit={() => {
                    setEditing(contact.id);
                  }}
                  onDelete={() => {
                    onDelete(contact);
                  }}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      {editing === NEW ? (
        <ContactForm
          contact={null}
          onCancel={close}
          onSave={async (input) => {
            await onSave(input);
            close();
          }}
        />
      ) : (
        <Button
          ref={addButton}
          size="sm"
          variant="outline"
          onClick={() => {
            setEditing(NEW);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('addContact')}
        </Button>
      )}
    </div>
  );
}

function NoteForm({
  note,
  onSave,
  onCancel,
}: {
  note: Note | null;
  onSave: (body: string) => Promise<void>;
  onCancel?: () => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsPeopleAndNotes');
  const [body, setBody] = React.useState(note?.body ?? '');
  const { saving, error, save } = useSave();
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save(async () => {
          await onSave(body.trim());
          setBody('');
        });
      }}
    >
      <Textarea
        aria-label={note ? t('editNote') : t('newNote')}
        placeholder={t('addANote')}
        maxLength={APPLICATION_LIMITS.note}
        rows={3}
        autoFocus={note !== null}
        readOnly={saving}
        value={body}
        onChange={(event) => {
          setBody(event.target.value);
        }}
      />
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          variant={note ? 'primary' : 'outline'}
          loading={saving}
          disabled={!body.trim()}
        >
          {note ? t('saveNote') : t('addNote')}
        </Button>
        {onCancel ? (
          <Button size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
            {t('cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function Notes({
  notes,
  onSave,
  onDelete,
}: {
  notes: Note[];
  onSave: (body: string, id?: string) => Promise<void>;
  onDelete: (note: Note) => void;
}): React.ReactElement {
  const [editing, setEditing] = React.useState<string | null>(null);
  return (
    <div className="space-y-4">
      <NoteForm note={null} onSave={(body) => onSave(body)} />
      <ul className="space-y-3">
        {notes.map((note) => (
          <li key={note.id} className="border-t border-[var(--color-border)] pt-3">
            {editing === note.id ? (
              <NoteForm
                note={note}
                onCancel={() => {
                  setEditing(null);
                }}
                onSave={async (body) => {
                  await onSave(body, note.id);
                  setEditing(null);
                }}
              />
            ) : (
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    {new Date(note.created_at).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                  <p className="whitespace-pre-wrap text-sm text-[var(--color-text)] [overflow-wrap:anywhere]">
                    {note.body}
                  </p>
                </div>
                <RowActions
                  name="note"
                  onEdit={() => {
                    setEditing(note.id);
                  }}
                  onDelete={() => {
                    onDelete(note);
                  }}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
