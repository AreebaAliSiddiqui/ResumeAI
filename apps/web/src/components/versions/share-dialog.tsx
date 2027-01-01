'use client';

import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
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
  {
    value: 'never',
    get label() {
      return translate('VersionsShareDialog.neverExpires');
    },
  },
  {
    value: '1',
    get label() {
      return translate('VersionsShareDialog.expiresIn1Day');
    },
  },
  {
    value: '7',
    get label() {
      return translate('VersionsShareDialog.expiresIn7Days');
    },
  },
  {
    value: '30',
    get label() {
      return translate('VersionsShareDialog.expiresIn30Days');
    },
  },
  {
    value: '90',
    get label() {
      return translate('VersionsShareDialog.expiresIn90Days');
    },
  },
];
const DAY_MS = 24 * 3600_000;

type Message = { tone: 'error' | 'success'; text: string } | null;

function errorText(err: unknown): string {
  return err instanceof Error
    ? err.message
    : translate('VersionsShareDialog.somethingWentWrongPleaseTryAgain');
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
  const t = useTranslations('VersionsShareDialog');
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
          <span className="mb-1.5 block text-xs font-medium">{t('expiry')}</span>
          <Select value={expiry} onValueChange={setExpiry}>
            <SelectTrigger aria-label={t('expiry')}>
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
            {t('passwordOptional')}
          </label>
          <Input
            id={`${id}-password`}
            type="password"
            autoComplete="new-password"
            maxLength={SHARE_PASSWORD_LENGTH.max}
            value={password}
            error={
              tooShort
                ? t('useAtLeastMinCharacters', { min: SHARE_PASSWORD_LENGTH.min })
                : undefined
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
          {t.rich('letSearchEnginesListThisPage', {
            span: (chunks) => (
              <span className="block text-xs text-[var(--color-text-secondary)]">{chunks}</span>
            ),
            password: String(Boolean(password)),
          })}
        </span>
      </label>
      <Button type="submit" size="sm" loading={saving} disabled={tooShort}>
        {saving ? null : <Link2 className="h-4 w-4" aria-hidden="true" />}
        {t('createLink')}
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
  const t = useTranslations('VersionsShareDialog');
  const [confirming, setConfirming] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const url = `${window.location.origin}/r/${link.slug}`;

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      onMessage({ tone: 'success', text: t('linkCopied') });
    } catch {
      onMessage({ tone: 'error', text: t('couldNotCopySelectTheLink') });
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
          <Badge variant="danger">{t('expired')}</Badge>
        ) : (
          <Badge variant="success">{t('active')}</Badge>
        )}
        {link.has_password ? (
          <Badge>
            <Lock className="h-3 w-3" aria-hidden="true" />
            {t('password')}
          </Badge>
        ) : null}
        {link.allow_indexing ? <Badge>{t('searchEnginesAllowed')}</Badge> : null}
        <span>{t('views', { count: link.view_count })}</span>
        {link.last_viewed_at ? (
          <span>
            {t('lastViewedLastviewedat', { lastViewedAt: formatTime(link.last_viewed_at) })}
          </span>
        ) : null}
        {link.expires_at && !link.is_expired ? (
          <span>{t('expiresExpiresat', { expiresAt: formatTime(link.expires_at) })}</span>
        ) : null}
      </div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="w-full text-sm">{t('theLinkStopsWorkingRightAway')}</p>
          <Button
            autoFocus
            size="sm"
            variant="destructive"
            loading={pending}
            onClick={() => void handleRevoke()}
          >
            {t('revokeLink')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => {
              setConfirming(false);
            }}
          >
            {t('keepIt')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {link.is_expired ? null : (
            <>
              <Button size="sm" variant="outline" onClick={() => void handleCopy()}>
                <Copy className="h-4 w-4" aria-hidden="true" />
                {t('copy')}
              </Button>
              <Button asChild size="sm" variant="ghost">
                <a href={url} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {t.rich('openNewTab', {
                    span: (chunks) => <span className="sr-only">{chunks}</span>,
                  })}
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
            {t('revoke')}
          </Button>
        </div>
      )}
    </li>
  );
}

function ShareLinks({ resumeId }: { resumeId: string }): React.ReactElement {
  const t = useTranslations('VersionsShareDialog');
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
            setMessage({ tone: 'success', text: t('linkCreated') });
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
            {t('tryAgain')}
          </Button>
        </div>
      ) : links.data === undefined ? (
        <div role="status" aria-label={t('loadingLinks')}>
          <Skeleton className="h-24 w-full" />
        </div>
      ) : links.data.length === 0 ? (
        <p className="text-sm text-[var(--color-text-secondary)]">{t('thisResumeHasNoLinksYet')}</p>
      ) : (
        <ul aria-label={t('shareLinks')} className="space-y-3">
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
                  setMessage({ tone: 'success', text: t('linkRevoked') });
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
  const t = useTranslations('VersionsShareDialog');
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader className="pr-8 [overflow-wrap:anywhere]">
          <DialogTitle>{t('shareTitle', { title: target?.title ?? '' })}</DialogTitle>
          <DialogDescription>{t('anyoneWithALinkSeesThe')}</DialogDescription>
        </DialogHeader>
        {target ? <ShareLinks key={target.id} resumeId={target.id} /> : null}
      </DialogContent>
    </Dialog>
  );
}
