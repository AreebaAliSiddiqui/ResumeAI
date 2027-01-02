'use client';

import * as React from 'react';
import { BookOpenCheck, Pencil, Trash2 } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Textarea,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { Tip } from '@/components/onboarding/tip';
import {
  createFact,
  deleteFact,
  FACT_MAX_LENGTH,
  listFacts,
  updateFact,
  type Fact,
} from '@/lib/facts-api';
import { groupFacts } from '@/lib/gap-coach';
import { ResumeApiError } from '@/lib/resumes-api';

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ResumeApiError ? err.message : fallback;
}

function FactItem({
  fact,
  onSaved,
  onDelete,
}: {
  fact: Fact;
  onSaved: (fact: Fact) => void;
  onDelete: (button: HTMLElement) => void;
}): React.ReactElement {
  const [draft, setDraft] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const editButtonRef = React.useRef<HTMLButtonElement>(null);
  const fieldRef = React.useRef<HTMLTextAreaElement>(null);
  const editing = draft !== null;
  const wasEditing = React.useRef(false);

  React.useEffect(() => {
    if (editing) fieldRef.current?.focus();
    else if (wasEditing.current) editButtonRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  async function handleSave(): Promise<void> {
    if (!draft?.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(await updateFact(fact.id, draft.trim()));
      setDraft(null);
    } catch (err: unknown) {
      setError(messageOf(err, 'Could not save this fact. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li
      id={`fact-${fact.id}`}
      tabIndex={-1}
      // Also without a keyboard, because a bullet links to its fact.
      className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 focus:outline-2 focus:outline-[var(--color-focus-ring)]"
    >
      {fact.question ? (
        <p className="text-xs text-[var(--color-text-secondary)]">{fact.question}</p>
      ) : null}
      {editing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
        >
          <Textarea
            ref={fieldRef}
            aria-label="Edit fact"
            rows={4}
            maxLength={FACT_MAX_LENGTH}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
            }}
          />
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={!draft.trim()} aria-disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
            {fact.text}
          </p>
          <div className="-my-2 -mr-2 flex shrink-0">
            <Button
              ref={editButtonRef}
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`Edit fact: ${fact.text.slice(0, 60)}`}
              onClick={() => {
                setDraft(fact.text);
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`Delete fact: ${fact.text.slice(0, 60)}`}
              onClick={(e) => {
                onDelete(e.currentTarget);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function FactBank(): React.ReactElement {
  const [facts, setFacts] = React.useState<Fact[] | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const [addError, setAddError] = React.useState<string | null>(null);
  const [toDelete, setToDelete] = React.useState<Fact | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [missing, setMissing] = React.useState(false);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const focusAfterDialog = React.useRef<HTMLElement | null>(null);
  const fieldId = React.useId();

  const load = React.useCallback(async (): Promise<void> => {
    setLoadError(null);
    try {
      setFacts(await listFacts());
    } catch (err: unknown) {
      setLoadError(messageOf(err, 'Could not load your fact bank.'));
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // A bullet links to its fact, which only exists on the page once the list has loaded.
  const loaded = facts !== null;
  React.useEffect(() => {
    if (!loaded || !window.location.hash.startsWith('#fact-')) return;
    const target = document.getElementById(window.location.hash.slice(1));
    setMissing(!target);
    target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    target?.focus({ preventScroll: true });
  }, [loaded]);

  async function handleAdd(): Promise<void> {
    if (!text.trim() || adding) return;
    setAdding(true);
    setAddError(null);
    try {
      const fact = await createFact({ text: text.trim() });
      setFacts((prev) => [fact, ...(prev ?? [])]);
      setText('');
    } catch (err: unknown) {
      setAddError(messageOf(err, 'Could not save this fact. Please try again.'));
    } finally {
      setAdding(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!toDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteFact(toDelete.id);
    } catch (err: unknown) {
      // Already gone, for example deleted in another tab.
      if (!(err instanceof ResumeApiError && err.status === 404)) {
        setDeleteError(messageOf(err, 'Could not delete this fact. Please try again.'));
        setDeleting(false);
        return;
      }
    }
    setFacts((prev) => prev?.filter((fact) => fact.id !== toDelete.id) ?? null);
    focusAfterDialog.current = headingRef.current;
    setDeleting(false);
    setToDelete(null);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fact Bank</h1>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          True things about your work, in your own words. Gap Coach and interview prep may only use
          what is written here.
        </p>
      </div>

      <Tip id="facts" />

      {missing ? (
        <p
          role="status"
          className="rounded-[var(--radius-md)] border border-[var(--color-gold)] bg-[var(--color-gold)]/15 px-4 py-3 text-sm"
        >
          The fact behind that bullet was deleted.
        </p>
      ) : null}

      <form
        className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleAdd();
        }}
      >
        <label htmlFor={fieldId} className="block text-sm font-semibold">
          Add a fact
        </label>
        <Textarea
          id={fieldId}
          rows={3}
          maxLength={FACT_MAX_LENGTH}
          placeholder="e.g. In 2023 I moved three services at Northwind to Kubernetes"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
        {addError ? <FormMessage tone="error">{addError}</FormMessage> : null}
        <Button type="submit" size="sm" disabled={!text.trim()} aria-disabled={adding}>
          {adding ? 'Saving…' : 'Add fact'}
        </Button>
      </form>

      <section aria-labelledby="facts-heading" className="space-y-3">
        <h2
          id="facts-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-semibold focus:outline-none"
        >
          Your facts{facts ? ` (${String(facts.length)})` : ''}
        </h2>
        {loadError ? (
          <div className="space-y-3">
            <FormMessage tone="error">{loadError}</FormMessage>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void load();
              }}
            >
              Try again
            </Button>
          </div>
        ) : !facts ? (
          <p className="text-sm text-[var(--color-text-secondary)]">Loading your facts…</p>
        ) : facts.length === 0 ? (
          <EmptyState
            icon={<BookOpenCheck className="h-8 w-8" aria-hidden="true" />}
            title="No facts yet"
            description="Add one above, or start Gap Coach from a missing requirement in Match Radar."
          />
        ) : (
          <div role="group" aria-label="Your facts" className="space-y-5">
            {groupFacts(facts).map(([requirement, items]) => (
              <section key={requirement} className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
                  {requirement || 'Added by you'}
                </h3>
                <ul className="space-y-2">
                  {items.map((fact) => (
                    <FactItem
                      key={fact.id}
                      fact={fact}
                      onSaved={(next) => {
                        setFacts((prev) => prev?.map((f) => (f.id === next.id ? next : f)) ?? null);
                      }}
                      onDelete={(button) => {
                        focusAfterDialog.current = button;
                        setDeleteError(null);
                        setToDelete(fact);
                      }}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>

      <Dialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setToDelete(null);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            focusAfterDialog.current?.focus();
          }}
        >
          <DialogHeader className="pr-8">
            <DialogTitle>Delete this fact?</DialogTitle>
            <DialogDescription>
              Bullets and answers written from it stay, but lose their source. This cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError ? <FormMessage tone="error">{deleteError}</FormMessage> : null}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={deleting}
              onClick={() => {
                setToDelete(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              aria-disabled={deleting}
              onClick={() => {
                void handleDelete();
              }}
            >
              {deleting ? 'Deleting…' : 'Delete fact'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
