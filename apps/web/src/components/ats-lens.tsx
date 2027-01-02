'use client';

import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import { Badge, Progress } from '@resumeai/ui';

import type { AtsField, AtsReport } from '@/lib/ats-api';

function scoreVariant(score: number): 'success' | 'warning' | 'danger' {
  if (score >= 85) return 'success';
  if (score >= 60) return 'warning';
  return 'danger';
}

const FIELD_STATUS: Record<AtsField['status'], { label: string; icon: React.ReactElement }> = {
  found: {
    get label() {
      return translate('AtsLens.found');
    },
    icon: <CheckCircle2 className="h-4 w-4 text-[var(--color-success)]" aria-hidden="true" />,
  },
  unclear: {
    get label() {
      return translate('AtsLens.unclear');
    },
    icon: <HelpCircle className="h-4 w-4 text-[var(--color-warning)]" aria-hidden="true" />,
  },
  missing: {
    get label() {
      return translate('AtsLens.missing');
    },
    icon: <XCircle className="h-4 w-4 text-[var(--color-danger)]" aria-hidden="true" />,
  },
};

/** What a tracking system reads from the exported PDF, to compare with the page beside it. */
export function AtsLensPanel({ report }: { report: AtsReport }): React.ReactElement {
  const t = useTranslations('AtsLens');
  const heading = React.useRef<HTMLHeadingElement>(null);
  // The button is in another column, or far above on a small screen.
  React.useEffect(() => {
    heading.current?.focus();
  }, [report]);

  return (
    <section
      aria-labelledby="ats-lens-heading"
      className="min-w-0 space-y-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
    >
      <div className="space-y-2">
        <h2
          id="ats-lens-heading"
          ref={heading}
          tabIndex={-1}
          className="text-base font-semibold text-[var(--color-text)] outline-none"
        >
          {t('atsLens')}
        </h2>
        <p className="flex items-baseline gap-2">
          <span data-testid="ats-score" className="text-3xl font-semibold text-[var(--color-text)]">
            {report.score}
          </span>
          <span className="text-sm text-[var(--color-text-secondary)]">
            {t('n100AtsSafetyScore')}
          </span>
        </p>
        <Progress
          aria-label={t('atsSafetyScore')}
          value={report.score}
          variant={scoreVariant(report.score)}
        />
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-[var(--color-text)]">
          {t('formattingProblems')}
        </h3>
        {report.flags.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-[var(--color-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('noneFoundThisPdfShouldBe')}
          </p>
        ) : (
          <ul className="space-y-2">
            {report.flags.map((flag) => (
              <li
                key={flag.title}
                className="space-y-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium text-[var(--color-text)]">
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 text-[var(--color-danger)]"
                      aria-hidden="true"
                    />
                    {flag.title}
                  </span>
                  <Badge variant="danger">−{flag.penalty}</Badge>
                </div>
                <p className="text-xs text-[var(--color-text-secondary)]">{flag.message}</p>
                {flag.pages.length > 0 ? (
                  <p className="text-xs text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
                    {t('pagePages', { pages: flag.pages.join(', ') })}
                    {flag.examples.length > 0
                      ? `: ${flag.examples.map((text) => `“${text}”`).join(', ')}`
                      : ''}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {report.fields.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[var(--color-text)]">{t('fields')}</h3>
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={t('fields')}>
            <table className="w-full text-left text-xs">
              <thead className="text-[var(--color-text-secondary)]">
                <tr>
                  <th scope="col" className="py-1 pr-3 font-medium">
                    {t('field')}
                  </th>
                  <th scope="col" className="py-1 pr-3 font-medium">
                    {t('onYourResume')}
                  </th>
                  <th scope="col" className="py-1 pr-3 font-medium">
                    {t('readFromThePdf')}
                  </th>
                  <th scope="col" className="py-1 font-medium">
                    {t('status')}
                  </th>
                </tr>
              </thead>
              <tbody className="text-[var(--color-text)]">
                {report.fields.map((field) => (
                  <tr key={field.key} className="border-t border-[var(--color-border)] align-top">
                    <th scope="row" className="py-1.5 pr-3 font-medium">
                      {field.label}
                    </th>
                    <td className="py-1.5 pr-3 [overflow-wrap:anywhere]">{field.expected}</td>
                    <td className="py-1.5 pr-3 [overflow-wrap:anywhere]">
                      {field.extracted ?? '—'}
                    </td>
                    <td className="py-1.5">
                      <span className="inline-flex items-center gap-1">
                        {FIELD_STATUS[field.status].icon}
                        {FIELD_STATUS[field.status].label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-[var(--color-text)]">
          {t('textInReadingOrder')}
        </h3>
        <ol
          aria-label={t('textInReadingOrder')}
          tabIndex={0}
          className="max-h-96 list-decimal space-y-1 overflow-auto rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] py-3 pl-12 pr-3 font-mono text-xs text-[var(--color-text)] [overflow-wrap:anywhere]"
        >
          {report.lines.map((line, index) => (
            <li key={index}>{line.text}</li>
          ))}
        </ol>
        {report.truncated ? (
          <p className="text-xs text-[var(--color-text-secondary)]">{t('thisPdfIsVeryLongSo')}</p>
        ) : null}
      </div>
    </section>
  );
}
