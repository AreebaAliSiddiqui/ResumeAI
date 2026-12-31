'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileText, GitBranch, GitCompare, Share2 } from 'lucide-react';
import { Badge, Button, EmptyState, Skeleton } from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { buildTree, getVersionTree, type TreeBranch } from '@/lib/version-tree';
import { ShareDialog, type ShareTarget } from './share-dialog';

export const TREE_KEY = ['version-tree'];

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function TreeCard({
  item,
  onShare,
}: {
  item: TreeBranch;
  onShare: (target: ShareTarget) => void;
}): React.ReactElement {
  const isMaster = item.parent_id === null;
  return (
    <div
      className={`min-w-0 max-w-2xl rounded-[var(--radius-md)] border bg-[var(--color-surface)] p-4 ${
        isMaster
          ? 'border-[var(--color-primary)] shadow-[var(--shadow-sm)]'
          : 'border-[var(--color-border)]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={isMaster ? 'primary' : 'secondary'}>
          {isMaster ? 'Master' : 'Tailored'}
        </Badge>
        <Badge variant="outline">v{item.version}</Badge>
        <span className="text-xs text-[var(--color-text-secondary)]">
          Edited {formatDay(item.updated_at)}
        </span>
      </div>
      <Link
        href={`/app/resumes/${item.id}`}
        className="mt-2 block font-semibold text-[var(--color-text)] [overflow-wrap:anywhere] hover:text-[var(--color-primary)]"
      >
        {item.title}
      </Link>
      {isMaster ? null : (
        <p className="mt-0.5 text-xs text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
          {item.tailored_for ? `For ${item.tailored_for}` : 'Tailored resume'}
          {item.parent_version ? ` · from v${String(item.parent_version)}` : ''}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <Link
            href={`/app/resumes/compare?target=${item.id}`}
            aria-label={`Compare ${item.title}`}
          >
            <GitCompare className="h-4 w-4" aria-hidden="true" />
            Compare
          </Link>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Share ${item.title}`}
          onClick={() => {
            onShare(item);
          }}
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          Share
        </Button>
      </div>
    </div>
  );
}

const LINE = 'absolute border-[var(--color-border-strong)]';

/** Draws the lines from a resume to its branches. They stop indenting when it gets narrow. */
function Branches({
  items,
  label,
  depth,
  onShare,
}: {
  items: TreeBranch[];
  label: string;
  depth: number;
  onShare: (target: ShareTarget) => void;
}): React.ReactElement {
  return (
    <ul aria-label={label} className={depth <= 3 ? 'ml-3 sm:ml-6' : ''}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <li key={item.id} className="relative pl-5 pt-4 sm:pl-8">
            <span
              aria-hidden="true"
              className={`${LINE} left-0 top-0 h-10 w-5 rounded-bl-[var(--radius-md)] border-b-2 border-l-2 sm:w-8`}
            />
            {isLast ? null : (
              <span aria-hidden="true" className={`${LINE} bottom-0 left-0 top-0 border-l-2`} />
            )}
            <TreeCard item={item} onShare={onShare} />
            {item.branches.length > 0 ? (
              <Branches
                items={item.branches}
                label={`Tailored from ${item.title}`}
                depth={depth + 1}
                onShare={onShare}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function VersionTree(): React.ReactElement {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: TREE_KEY,
    queryFn: getVersionTree,
    // Always fresh: a resume may just have been tailored or edited.
    staleTime: 0,
  });
  const [shared, setShared] = React.useState<ShareTarget | null>(null);
  const masters = buildTree(data ?? []);
  const hasBranches = masters.some((master) => master.branches.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Version tree
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Your master resumes, and the versions you tailored from them.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/app/resumes">All resumes</Link>
        </Button>
      </div>

      {error ? (
        <div className="space-y-3">
          <FormMessage tone="error">{error.message}</FormMessage>
          <Button variant="outline" loading={isFetching} onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : data === undefined ? (
        <div role="status" aria-label="Loading the version tree" className="max-w-2xl space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="ml-8 h-32" />
        </div>
      ) : masters.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-8 w-8" aria-hidden="true" />}
          title="No resumes yet"
          description="Add your master resume first. Versions that you tailor appear below it."
          action={
            <Button asChild>
              <Link href="/app/resumes">Add a resume</Link>
            </Button>
          }
        />
      ) : (
        <>
          {hasBranches ? null : (
            <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-text-secondary)]">
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              Nothing is tailored yet.
              <Link
                href="/app/jobs"
                className="font-medium text-[var(--color-primary)] underline underline-offset-4"
              >
                Tailor a resume for a job
              </Link>
            </p>
          )}
          <ul aria-label="Master resumes" className="space-y-8">
            {masters.map((master) => (
              <li key={master.id}>
                <TreeCard item={master} onShare={setShared} />
                {master.branches.length > 0 ? (
                  <Branches
                    items={master.branches}
                    label={`Tailored from ${master.title}`}
                    depth={1}
                    onShare={setShared}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
      <ShareDialog
        target={shared}
        onClose={() => {
          setShared(null);
        }}
      />
    </div>
  );
}
