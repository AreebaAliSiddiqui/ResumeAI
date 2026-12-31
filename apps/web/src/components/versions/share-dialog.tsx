'use client';

import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, Link2, Lock } from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import {
  createShareLink,
  listShareLinks,
  revokeShareLink,
  SHARE_PASSWORD_LENGTH,
  type ShareLink,
} from '@/lib/share-links-api';

export interface ShareTarget {
  id: string;
  title: string;
}

const EXPIRY_OPTIONS = [
  { value: 'never', label: 'Never expires' },
  { value: '1', label: 'Expires in 1 day' },
  { value: '7', label: 'Expires in 7 days' },
  { value: '30', label: 'Expires in 30 days' },
  { value: '90', label: 'Expires in 90 days' },
];
const DAY_MS = 24 * 3600_000;

type Message = { tone: 'error' | 'success'; text: string } | null;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function CreateLinkForm({
  onCreate,
}: {
  onCreate: (options: {
    expires_at: string | null;
    password: string | null;
    allow_indexing: boolean;
  }) => Promise<boolean>;
}): React.ReactElement {
  const id = React.useId();
  const [expiry, setExpiry] = React.useState('never');
  const [password, setPassword] = React.useState('');
  const [allowIndexing, setAllowIndexing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const tooShort = password !== '' && password.length < SHARE_PASSWORD_LENGTH.min;

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (saving || tooShort) return;
    setSaving(true);
    const created = await onCreate({
      expires_at:
        expiry === 'never' ? null : new Date(Date.now() + Number(expiry) * DAY_MS).toISOString(),
      password: password || null,
      allow_indexing: allowIndexing && !password,
    });
    setSaving(false);
    if (created) setPassword('');
  }

  return (
    <form
      className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4"
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <span className="mb-1.5 block text-xs font-medium">Expiry</span>
          <Select value={expiry} onValueChange={setExpiry}>
            <SelectTrigger aria-label="Expiry">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EXPIRY_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor={`${id}-password`} className="mb-1.5 block text-xs font-medium">
            Password (optional)
          </label>
          <Input
            id={`${id}-password`}
            type="password"
            autoComplete="new-password"
            maxLength={SHARE_PASSWORD_LENGTH.max}
            value={password}
            error={
              tooShort ? `Use at least ${String(SHARE_PASSWORD_LENGTH.min)} characters.` : undefined
            }
            onChange={(event) => {
              setPassword(event.target.value);
            }}
          />
        </div>
      </div>
      <label className="flex items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]"
          checked={allowIndexing && !password}
          disabled={password !== ''}
          onChange={(event) => {
            setAllowIndexing(event.target.checked);
          }}
        />
        <span>
          Let search engines list this page
          <span className="block text-xs text-[var(--color-text-secondary)]">
            {password ? 'Not possible with a password.' : 'Off by default.'}
          </span>
        </span>
      </label>
      <Button type="submit" size="sm" loading={saving} disabled={tooShort}>
        {saving ? null : <Link2 className="h-4 w-4" aria-hidden="true" />}
        Create link
      </Button>
    </form>
  );
}

function LinkRow({
  link,
  onMessage,
  onRevoke,
}: {
  link: ShareLink;
  onMessage: (message: Message) => void;
  onRevoke: () => Promise<void>;
}): React.ReactElement {
  const [confirming, setConfirming] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const url = `${window.location.origin}/r/${link.slug}`;

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      onMessage({ tone: 'success', text: 'Link copied.' });
    } catch {
      onMessage({ tone: 'error', text: 'Could not copy. Select the link and copy it yourself.' });
    }
  }

  async function handleRevoke(): Promise<void> {
    setPending(true);
    await onRevoke();
    setPending(false);
    setConfirming(false);
  }

  return (
    <li className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4">
      <p className="select-all text-sm font-medium [overflow-wrap:anywhere]">{url}</p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
        {link.is_expired ? (
          <Badge variant="danger">Expired</Badge>
        ) : (
          <Badge variant="success">Active</Badge>
        )}
        {link.has_password ? (
          <Badge>
            <Lock className="h-3 w-3" aria-hidden="true" />
            Password
          </Badge>
        ) : null}
        {link.allow_indexing ? <Badge>Search engines allowed</Badge> : null}
        <span>{link.view_count === 1 ? '1 view' : `${String(link.view_count)} views`}</span>
        {link.last_viewed_at ? <span>Last viewed {formatTime(link.last_viewed_at)}</span> : null}
        {link.expires_at && !link.is_expired ? (
          <span>Expires {formatTime(link.expires_at)}</span>
        ) : null}
      </div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="w-full text-sm">
            The link stops working right away, and cannot be restored.
          </p>
          <Button
            autoFocus
            size="sm"
            variant="destructive"
            loading={pending}
            onClick={() => void handleRevoke()}
          >
            Revoke link
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => {
              setConfirming(false);
            }}
          >
            Keep it
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {link.is_expired ? null : (
            <>
              <Button size="sm" variant="outline" onClick={() => void handleCopy()}>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy
              </Button>
              <Button asChild size="sm" variant="ghost">
                <a href={url} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Open<span className="sr-only"> (new tab)</span>
                </a>
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-[var(--color-danger)]"
            onClick={() => {
              setConfirming(true);
            }}
          >
            Revoke
          </Button>
        </div>
      )}
    </li>
  );
}

function ShareLinks({ resumeId }: { resumeId: string }): React.ReactElement {
  const client = useQueryClient();
  const queryKey = ['share-links', resumeId];
  // Always fresh, because of the view counts.
  const links = useQuery({ queryKey, queryFn: () => listShareLinks(resumeId), staleTime: 0 });
  const [message, setMessage] = React.useState<Message>(null);

  function setLinks(change: (current: ShareLink[]) => ShareLink[]): void {
    client.setQueryData<ShareLink[]>(queryKey, (current) => change(current ?? []));
  }

  return (
    <div className="mt-4 space-y-4">
      <CreateLinkForm
        onCreate={async (options) => {
          setMessage(null);
          try {
            const created = await createShareLink(resumeId, options);
            setLinks((current) => [created, ...current.filter((item) => item.id !== created.id)]);
            setMessage({ tone: 'success', text: 'Link created.' });
            return true;
          } catch (err: unknown) {
            setMessage({ tone: 'error', text: errorText(err) });
            return false;
          }
        }}
      />
      {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}
      {links.error ? (
        <div className="space-y-2">
          <FormMessage tone="error">{links.error.message}</FormMessage>
          <Button
            size="sm"
            variant="outline"
            loading={links.isFetching}
            onClick={() => void links.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : links.data === undefined ? (
        <div role="status" aria-label="Loading links">
          <Skeleton className="h-24 w-full" />
        </div>
      ) : links.data.length === 0 ? (
        <p className="text-sm text-[var(--color-text-secondary)]">
          This resume has no links yet, so only you can see it.
        </p>
      ) : (
        <ul aria-label="Share links" className="space-y-3">
          {links.data.map((link) => (
            <LinkRow
              key={link.id}
              link={link}
              onMessage={setMessage}
              onRevoke={async () => {
                setMessage(null);
                try {
                  await revokeShareLink(link.id);
                  setLinks((current) => current.filter((item) => item.id !== link.id));
                  setMessage({ tone: 'success', text: 'Link revoked.' });
                } catch (err: unknown) {
                  setMessage({ tone: 'error', text: errorText(err) });
                  await links.refetch();
                }
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

export function ShareDialog({
  target,
  onClose,
}: {
  target: ShareTarget | null;
  onClose: () => void;
}): React.ReactElement {
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader className="pr-8 [overflow-wrap:anywhere]">
          <DialogTitle>Share {target?.title}</DialogTitle>
          <DialogDescription>
            Anyone with a link sees the latest saved version, including your contact details.
          </DialogDescription>
        </DialogHeader>
        {target ? <ShareLinks key={target.id} resumeId={target.id} /> : null}
      </DialogContent>
    </Dialog>
  );
}
