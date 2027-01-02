import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { ArrowUpToLine } from 'lucide-react';
import { Badge, Button } from '@resumeai/ui';

import type { DiffEntry, DiffLine, DiffSection, LineStatus } from '@/lib/version-tree';

const STATUS: Record<
  LineStatus,
  { label: string; variant: 'success' | 'danger' | 'warning' | 'default' }
> = {
  added: {
    get label() {
      return translate('VersionsDiffView.added');
    },
    variant: 'success',
  },
  removed: {
    get label() {
      return translate('VersionsDiffView.removed');
    },
    variant: 'danger',
  },
  changed: {
    get label() {
      return translate('VersionsDiffView.changed');
    },
    variant: 'warning',
  },
  unchanged: {
    get label() {
      return translate('VersionsDiffView.unchanged');
    },
    variant: 'default',
  },
};

export function DiffText({ line }: { line: Pick<DiffLine, 'segments'> }): React.ReactElement {
  return (
    <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">
      {line.segments.map((segment, index) => {
        if (segment.op === 'insert') {
          return (
            <ins
              key={index}
              className="rounded-sm bg-[var(--color-success-soft)] text-[var(--color-success)] underline decoration-1 underline-offset-2"
            >
              {segment.text}
            </ins>
          );
        }
        if (segment.op === 'delete') {
          return (
            <del
              key={index}
              className="rounded-sm bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
            >
              {segment.text}
            </del>
          );
        }
        return <span key={index}>{segment.text}</span>;
      })}
    </p>
  );
}

function PromotionAction({
  line,
  onPromote,
}: {
  line: DiffLine;
  onPromote: (line: DiffLine) => void;
}): React.ReactElement | null {
  const t = useTranslations('VersionsDiffView');
  if (!line.promotion || line.status === 'removed') return null;
  if (line.promotion.state === 'same') {
    return <p className="text-xs text-[var(--color-text-secondary)]">{t('alreadyInTheMaster')}</p>;
  }
  if (line.promotion.state === 'no_entry') {
    return (
      <p className="text-xs text-[var(--color-text-secondary)]">
        {t('theMasterHasNoMatchingEntry')}
      </p>
    );
  }
  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={t('promoteToMasterAfter', { after: line.after ?? '' })}
      onClick={() => {
        onPromote(line);
      }}
    >
      <ArrowUpToLine className="h-4 w-4" aria-hidden="true" />
      {t('promoteToMaster')}
    </Button>
  );
}

function EntryView({
  entry,
  showUnchanged,
  onPromote,
}: {
  entry: DiffEntry;
  showUnchanged: boolean;
  onPromote: (line: DiffLine) => void;
}): React.ReactElement | null {
  const t = useTranslations('VersionsDiffView');
  const lines = showUnchanged
    ? entry.lines
    : entry.lines.filter((line) => line.status !== 'unchanged');
  if (lines.length === 0 && !entry.reordered) return null;
  return (
    <div className="space-y-3">
      {entry.title ? (
        <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{entry.title}</h3>
      ) : null}
      {entry.reordered ? (
        <p className="text-xs text-[var(--color-text-secondary)]">
          {t('theOrderOfTheBulletsChanged')}
        </p>
      ) : null}
      <ul className="space-y-3">
        {lines.map((line, index) => (
          <li
            key={line.bullet_id ?? `${line.label}-${String(index)}`}
            className="space-y-2 border-l-2 border-[var(--color-border-strong)] pl-3"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
              <Badge variant={STATUS[line.status].variant}>{STATUS[line.status].label}</Badge>
              <span>{line.label || t('bullet')}</span>
              {line.status === 'changed' && line.before === line.after ? (
                <span>{t('onlyTheFormattingChanged')}</span>
              ) : null}
            </div>
            <DiffText line={line} />
            <PromotionAction line={line} onPromote={onPromote} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DiffView({
  sections,
  showUnchanged,
  onPromote,
}: {
  sections: DiffSection[];
  showUnchanged: boolean;
  onPromote: (line: DiffLine) => void;
}): React.ReactElement {
  const t = useTranslations('VersionsDiffView');
  const shown = showUnchanged ? sections : sections.filter((section) => section.change_count > 0);
  return (
    <div className="space-y-4">
      {shown.map((section) => (
        <section
          key={section.key}
          aria-labelledby={`diff-${section.key}`}
          className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-6"
        >
          <h2 id={`diff-${section.key}`} className="text-base font-semibold">
            {section.title}
          </h2>
          {section.reordered ? (
            <p className="text-xs text-[var(--color-text-secondary)]">
              {t('theOrderOfTheEntriesChanged')}
            </p>
          ) : null}
          {section.entries.map((entry, index) => (
            <EntryView
              key={`${entry.title}-${String(index)}`}
              entry={entry}
              showUnchanged={showUnchanged}
              onPromote={onPromote}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
