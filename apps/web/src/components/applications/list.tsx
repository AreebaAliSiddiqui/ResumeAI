'use client';

import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, ArrowUpDown, Trash2 } from 'lucide-react';
import { Badge, Button } from '@resumeai/ui';

import {
  formatDay,
  formatSalary,
  isFollowUpDue,
  isoToDay,
  type Sort,
  type SortKey,
} from '@/lib/applications';
import type { ApplicationStatus, ApplicationSummary } from '@/lib/applications-api';
import { StatusSelect } from './status-select';

const COLUMNS: { key: SortKey; label: string }[] = [
  {
    key: 'job',
    get label() {
      return translate('ApplicationsList.job');
    },
  },
  {
    key: 'status',
    get label() {
      return translate('ApplicationsList.status');
    },
  },
  {
    key: 'applied',
    get label() {
      return translate('ApplicationsList.applied');
    },
  },
  {
    key: 'follow_up',
    get label() {
      return translate('ApplicationsList.followUp');
    },
  },
  {
    key: 'salary',
    get label() {
      return translate('ApplicationsList.salary');
    },
  },
  {
    key: 'updated',
    get label() {
      return translate('ApplicationsList.updated');
    },
  },
];
/** Dates and salaries are most useful from the newest and the highest. */
const DESCENDING_FIRST: SortKey[] = ['applied', 'salary', 'updated'];

export function ApplicationList({
  items,
  sort,
  today,
  busyIds,
  onSort,
  onOpen,
  onMove,
  onDelete,
}: {
  items: ApplicationSummary[];
  sort: Sort;
  today: string;
  busyIds: ReadonlySet<string>;
  onSort: (sort: Sort) => void;
  onOpen: (id: string) => void;
  onMove: (item: ApplicationSummary, status: ApplicationStatus) => void;
  onDelete: (item: ApplicationSummary) => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsList');
  return (
    <div
      role="region"
      aria-label={t('applicationsTable')}
      tabIndex={0}
      className="relative overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
    >
      <table className="w-full min-w-[56rem] text-left text-sm text-[var(--color-text)]">
        <thead className="border-b border-[var(--color-border)] text-xs text-[var(--color-text-secondary)]">
          <tr>
            {COLUMNS.map(({ key, label }) => {
              const active = sort.key === key;
              const Icon = active ? (sort.descending ? ArrowDown : ArrowUp) : ArrowUpDown;
              return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}
                  className="px-4 py-2 font-medium"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSort({
                        key,
                        descending: active ? !sort.descending : DESCENDING_FIRST.includes(key),
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] py-1 hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]"
                  >
                    {label}
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </th>
              );
            })}
            <th scope="col" className="px-4 py-2">
              <span className="sr-only">{t('actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              aria-busy={busyIds.has(item.id) || undefined}
              className="border-b border-[var(--color-border)] last:border-b-0"
            >
              <th scope="row" className="max-w-72 px-4 py-3 font-normal">
                <button
                  type="button"
                  onClick={() => {
                    onOpen(item.id);
                  }}
                  className="rounded-[var(--radius-sm)] text-left font-semibold [overflow-wrap:anywhere] hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]"
                >
                  {item.job_title}
                </button>
                {item.job_company ? (
                  <p className="text-xs text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
                    {item.job_company}
                  </p>
                ) : null}
              </th>
              <td className="px-4 py-3">
                <StatusSelect
                  value={item.status}
                  label={t('statusOfJobtitle', { jobTitle: item.job_title })}
                  disabled={busyIds.has(item.id)}
                  className="h-9 w-32"
                  onChange={(status) => {
                    onMove(item, status);
                  }}
                />
              </td>
              <td className="whitespace-nowrap px-4 py-3">
                {item.applied_at ? formatDay(isoToDay(item.applied_at)) : '–'}
              </td>
              <td className="whitespace-nowrap px-4 py-3">
                {item.follow_up_on === null ? (
                  '–'
                ) : isFollowUpDue(item, today) ? (
                  <Badge variant="warning">
                    {t('dueFollowupon', { followUpOn: formatDay(item.follow_up_on) })}
                  </Badge>
                ) : (
                  formatDay(item.follow_up_on)
                )}
              </td>
              <td className="px-4 py-3">{formatSalary(item) || '–'}</td>
              <td className="whitespace-nowrap px-4 py-3 text-[var(--color-text-secondary)]">
                {formatDay(isoToDay(item.updated_at))}
              </td>
              <td className="px-4 py-3 text-right">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t('deleteJobtitle', { jobTitle: item.job_title })}
                  disabled={busyIds.has(item.id)}
                  onClick={() => {
                    onDelete(item);
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
