'use client';

import * as React from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { PAGE_SIZE } from '@/lib/admin-api';

export const CARD =
  'rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-xs)]';

export function SectionHeading({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div>
      <h2 className="text-xl font-semibold text-[var(--color-text)]">{title}</h2>
      <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{children}</p>
    </div>
  );
}

/** Shows that data is loading or why it is missing, and otherwise the data. */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => React.ReactNode;
}): React.ReactElement {
  if (query.data !== undefined) {
    return (
      <>
        {query.isError ? (
          <FormMessage tone="error">Could not refresh. This may be out of date.</FormMessage>
        ) : null}
        {children(query.data)}
      </>
    );
  }
  if (query.isError) {
    return (
      <div className="space-y-3">
        <FormMessage tone="error">{query.error.message}</FormMessage>
        <Button
          size="sm"
          variant="outline"
          loading={query.isFetching}
          onClick={() => void query.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-10" />
      <Skeleton className="h-32" />
    </div>
  );
}

/** A table that scrolls inside its own box on small screens. */
export function DataTable({
  label,
  head,
  children,
}: {
  label: string;
  head: string[];
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
    >
      <table className="w-full text-left text-sm text-[var(--color-text)] [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_th]:px-4 [&_th]:py-3">
        <thead className="text-xs text-[var(--color-text-secondary)]">
          <tr>
            {head.map((name) => (
              <th key={name} scope="col" className="whitespace-nowrap font-medium">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_tr]:border-t [&_tr]:border-[var(--color-border)]">{children}</tbody>
      </table>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <p className={`${CARD} text-center text-sm text-[var(--color-text-secondary)]`}>{children}</p>
  );
}

export function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
}): React.ReactElement | null {
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages <= 1 && page === 0) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
      <p className="text-[var(--color-text-secondary)]">
        Page {page + 1} of {Math.max(pages, 1)}, {total} in total
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page === 0}
          onClick={() => {
            onChange(page - 1);
          }}
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page + 1 >= pages}
          onClick={() => {
            onChange(page + 1);
          }}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}

const ALL = 'all';

/** A filter in which the empty value stands for everything. */
export function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}): React.ReactElement {
  return (
    <Select
      value={value || ALL}
      onValueChange={(next) => {
        onChange(next === ALL ? '' : next);
      }}
    >
      <SelectTrigger aria-label={label} className="w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value || ALL}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
