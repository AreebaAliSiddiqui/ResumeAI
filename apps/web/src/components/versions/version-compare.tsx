'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, FileText } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { listResumeVersions } from '@/lib/applications-api';
import { ResumeConflictError } from '@/lib/resumes-api';
import {
  compareVersions,
  getVersionTree,
  promoteBullet,
  readComparison,
  type DiffLine,
  type TreeNode,
  type VersionChoice,
  type VersionComparison,
} from '@/lib/version-tree';
import { DiffView } from './diff-view';
import { TREE_KEY } from './version-tree';

const COMPARE_KEY = 'version-comparison';

function VersionPicker({
  label,
  nodes,
  value,
  onChange,
}: {
  label: string;
  nodes: TreeNode[];
  value: VersionChoice;
  /** Null chooses the latest version, also after it changes. */
  onChange: (id: string, version: number | null) => void;
}): React.ReactElement {
  const t = useTranslations('VersionsVersionCompare');
  const latest = nodes.find((node) => node.id === value.id)?.version ?? value.version;
  const versions = useQuery({
    queryKey: ['resume-versions', value.id, latest],
    queryFn: () => listResumeVersions(value.id),
  });
  const known = versions.data ?? [];
  const isKnown = known.some((item) => item.version === value.version);
  return (
    <fieldset className="min-w-0 flex-1 space-y-2">
      <legend className="mb-1.5 text-xs font-medium">{label}</legend>
      <Select
        value={value.id}
        onValueChange={(id) => {
          onChange(id, null);
        }}
      >
        <SelectTrigger aria-label={t('labelResume', { label })} className="[&>span]:truncate">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {nodes.map((node) => (
            <SelectItem key={node.id} value={node.id}>
              {node.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={String(value.version)}
        onValueChange={(version) => {
          onChange(value.id, Number(version) === latest ? null : Number(version));
        }}
      >
        <SelectTrigger aria-label={t('labelVersion', { label })}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {isKnown ? null : <SelectItem value={String(value.version)}>v{value.version}</SelectItem>}
          {known.map((item) => (
            <SelectItem key={item.id} value={String(item.version)}>
              v{item.version}
              {item.version === latest ? t('latest') : ''} ·{' '}
              {new Date(item.created_at).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </fieldset>
  );
}

function PromoteDialog({
  line,
  comparison,
  onClose,
  onPromoted,
  onConflict,
}: {
  line: DiffLine | null;
  comparison: VersionComparison;
  onClose: () => void;
  onPromoted: (version: number) => Promise<void>;
  onConflict: () => Promise<void>;
}): React.ReactElement {
  const t = useTranslations('VersionsVersionCompare');
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const master = comparison.master;

  function close(): void {
    setError(null);
    onClose();
  }

  async function handlePromote(): Promise<void> {
    if (!line?.bullet_id || !master) return;
    setPending(true);
    setError(null);
    try {
      const { target } = comparison;
      const saved = await promoteBullet(
        { id: target.resume_id, version: target.version },
        line.bullet_id,
        master.version,
      );
      await onPromoted(saved.master.version);
      close();
    } catch (err: unknown) {
      if (err instanceof ResumeConflictError) {
        // The text it would replace may be another one now, so it has to be confirmed again.
        await onConflict();
        close();
      } else {
        setError(err instanceof Error ? err.message : t('somethingWentWrongPleaseTryAgain'));
      }
    } finally {
      setPending(false);
    }
  }

  const replaced = line?.promotion?.state === 'replace' ? line.promotion.master_text : null;
  return (
    <Dialog
      open={line !== null}
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader className="pr-8 [overflow-wrap:anywhere]">
          <DialogTitle>{t('promoteThisBullet')}</DialogTitle>
          <DialogDescription>
            {t('thisSavesANewVersionOf', { title: master?.title ?? '' })}
          </DialogDescription>
        </DialogHeader>
        <dl className="mt-4 space-y-3 text-sm [overflow-wrap:anywhere]">
          {replaced === null ? null : (
            <div>
              <dt className="text-xs font-medium text-[var(--color-text-secondary)]">
                {t('inTheMasterNow')}
              </dt>
              <dd dir="auto">{replaced}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs font-medium text-[var(--color-text-secondary)]">
              {replaced === null ? t('newBulletInTheMaster') : t('replacedWith')}
            </dt>
            <dd dir="auto">{line?.after}</dd>
          </div>
        </dl>
        {error ? (
          <div className="mt-4">
            <FormMessage tone="error">{error}</FormMessage>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={close}>
            {t('cancel')}
          </Button>
          <Button loading={pending} onClick={() => void handlePromote()}>
            {t('promote')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function setChoice(side: 'base' | 'target', id: string, version: number | null): void {
  const url = new URL(window.location.href);
  url.searchParams.set(side, id);
  if (version === null) url.searchParams.delete(`${side}_version`);
  else url.searchParams.set(`${side}_version`, String(version));
  window.history.replaceState(null, '', url);
}

export function VersionCompare(): React.ReactElement {
  const t = useTranslations('VersionsVersionCompare');
  const client = useQueryClient();
  const params = useSearchParams();
  const tree = useQuery({ queryKey: TREE_KEY, queryFn: getVersionTree, staleTime: 0 });
  const nodes = tree.data ?? [];
  const choice = readComparison(params, nodes);
  const comparison = useQuery({
    queryKey: [COMPARE_KEY, choice],
    queryFn: () =>
      choice ? compareVersions(choice.base, choice.target) : Promise.reject(new Error()),
    enabled: choice !== null,
    staleTime: 0,
  });
  const [showUnchanged, setShowUnchanged] = React.useState(false);
  const [promoted, setPromoted] = React.useState<DiffLine | null>(null);
  const [message, setMessage] = React.useState<{ tone: 'error' | 'success'; text: string } | null>(
    null,
  );
  const messageRef = React.useRef<HTMLDivElement>(null);
  const error = tree.error ?? comparison.error;
  const result = comparison.data;

  function choose(side: 'base' | 'target', id: string, version: number | null): void {
    if (!choice) return;
    setMessage(null);
    // The other side keeps what it shows now, even if that was only the default.
    const other = side === 'base' ? 'target' : 'base';
    if (!params.has(other)) setChoice(other, choice[other].id, choice[other].version);
    setChoice(side, id, version);
  }

  function handleSwap(): void {
    if (!choice) return;
    setMessage(null);
    const pinned = (side: VersionChoice): number | null =>
      nodes.find((node) => node.id === side.id)?.version === side.version ? null : side.version;
    setChoice('base', choice.target.id, pinned(choice.target));
    setChoice('target', choice.base.id, pinned(choice.base));
  }

  async function reload(): Promise<void> {
    await client.invalidateQueries({ queryKey: TREE_KEY });
    await client.invalidateQueries({ queryKey: [COMPARE_KEY] });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('compareVersions')}</h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {t('seeWhatChangedAndPromoteStrong')}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/app/resumes/tree">{t('versionTree')}</Link>
        </Button>
      </div>

      {choice ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-6 md:flex-row md:items-end">
          <VersionPicker
            label={t('from')}
            nodes={nodes}
            value={choice.base}
            onChange={(id, version) => {
              choose('base', id, version);
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('swapTheTwoVersions')}
            onClick={handleSwap}
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <VersionPicker
            label={t('to')}
            nodes={nodes}
            value={choice.target}
            onChange={(id, version) => {
              choose('target', id, version);
            }}
          />
        </div>
      ) : null}

      <div ref={messageRef} tabIndex={-1} className="empty:hidden focus:outline-none">
        {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}
      </div>

      {error ? (
        <div className="space-y-3">
          <FormMessage tone="error">{error.message}</FormMessage>
          <Button
            variant="outline"
            loading={tree.isFetching || comparison.isFetching}
            onClick={() => void reload()}
          >
            {t('tryAgain')}
          </Button>
        </div>
      ) : tree.data?.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-8 w-8" aria-hidden="true" />}
          title={t('nothingToCompareYet')}
          description={t('addAResumeFirstEverySave')}
          action={
            <Button asChild>
              <Link href="/app/resumes">{t('addAResume')}</Link>
            </Button>
          }
        />
      ) : result === undefined ? (
        <div role="status" aria-label={t('loadingTheComparison')} className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm font-medium">
              {result.change_count === 0
                ? t('theseVersionsAreTheSame')
                : t('changes', { count: result.change_count })}
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--color-primary)]"
                checked={showUnchanged}
                onChange={(event) => {
                  setShowUnchanged(event.target.checked);
                }}
              />
              {t('showUnchangedText')}
            </label>
          </div>
          <DiffView
            sections={result.sections}
            showUnchanged={showUnchanged}
            onPromote={setPromoted}
          />
          <PromoteDialog
            line={promoted}
            comparison={result}
            onClose={() => {
              setPromoted(null);
            }}
            onPromoted={async (version) => {
              await reload();
              setMessage({
                tone: 'success',
                text: t('promotedTitleIsNowAtV', {
                  title: result.master?.title ?? t('theMaster'),
                  version,
                }),
              });
              messageRef.current?.focus();
            }}
            onConflict={async () => {
              await reload();
              setMessage({
                tone: 'error',
                text: t('theMasterResumeChangedInThe'),
              });
            }}
          />
        </>
      )}
    </div>
  );
}
