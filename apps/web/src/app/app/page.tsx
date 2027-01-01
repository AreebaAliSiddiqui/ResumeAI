import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  MoreHorizontal,
  TrendingUp,
} from 'lucide-react';
import { Badge, Button } from '@resumeai/ui';

import { GettingStarted } from '@/components/onboarding/getting-started';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageApp');
  return {
    title: t('dashboard'),
    description: t('tailorWorkspacePreviewWithSampleDocument'),
  };
}

const stats = [
  {
    get label() {
      return translate('PageApp.totalDocuments');
    },
    value: '248',
    delta: '+12%',
    icon: FileText,
  },
  {
    get label() {
      return translate('PageApp.thisMonth');
    },
    value: '86',
    delta: '+8%',
    icon: TrendingUp,
  },
  {
    get label() {
      return translate('PageApp.timeSaved');
    },
    value: '124h',
    delta: '+22%',
    icon: Clock,
  },
  {
    get label() {
      return translate('PageApp.completionRate');
    },
    value: '98.4%',
    delta: '+1%',
    icon: CheckCircle2,
  },
];

const recentDocs = [
  {
    get title() {
      return translate('PageApp.seniorBackendEngineerResume');
    },
    get time() {
      return translate('PageApp.n2MinAgo');
    },
    type: 'PDF',
  },
  {
    get title() {
      return translate('PageApp.productDesignerPortfolioCv');
    },
    get time() {
      return translate('PageApp.n5MinAgo');
    },
    type: 'DOCX',
  },
  {
    get title() {
      return translate('PageApp.dataAnalystCoverResume');
    },
    get time() {
      return translate('PageApp.n12MinAgo');
    },
    type: 'PDF',
  },
];

export default function AppDashboardPage(): React.ReactElement {
  const t = useTranslations('PageApp');
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">
              {t('welcomeBack')}
            </h1>
            <Badge variant="warning">{t('sampleData')}</Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {t('previewOfYourTailoringWorkspaceFigures')}
          </p>
        </div>
        <Button asChild className="w-full sm:w-auto">
          <Link href="/app/tailor">{t('quickTailor')}</Link>
        </Button>
      </div>

      <GettingStarted />

      {/* Stat cards */}
      <section
        id="stats"
        aria-label={t('sampleSummaryMetrics')}
        className="scroll-mt-20 rounded-[var(--radius-lg)] grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article
              key={stat.label}
              className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-xs)]"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-surface-2)] text-[var(--color-primary)]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <ArrowUpRight
                  className="h-4 w-4 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-4 text-xs font-medium text-[var(--color-text-secondary)]">
                {stat.label}
              </p>
              <p className="mt-1 text-3xl font-bold tracking-tight text-[var(--color-text)]">
                {stat.value}
              </p>
              <p className="mt-1 text-xs font-semibold text-[var(--color-success)]">
                ↑ {stat.delta}{' '}
                <span className="font-normal text-[var(--color-text-secondary)]">
                  {t('vsLastMonth')}
                </span>
              </p>
            </article>
          );
        })}
      </section>

      {/* Activity chart + recent docs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section
          id="activity"
          className="scroll-mt-20 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-xs)]"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[var(--color-text)]">{t('yourActivity')}</h2>
            <Badge variant="outline">{t('last30DaysSample')}</Badge>
          </div>

          <div className="mt-6">
            <svg
              viewBox="0 0 600 190"
              className="h-48 w-full"
              role="img"
              aria-label={t('sampleActivityLineChartShowingUpward')}
            >
              <defs>
                <linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-success)" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="var(--color-success)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {/* Horizontal grid */}
              {[30, 75, 120, 160].map((y) => (
                <line
                  key={y}
                  x1="0"
                  y1={y}
                  x2="600"
                  y2={y}
                  stroke="var(--color-border)"
                  strokeDasharray="4 4"
                />
              ))}
              {/* Area */}
              <path
                d="M0 140 C60 110, 110 95, 170 112 C230 128, 280 76, 340 84 C400 92, 460 66, 510 56 C550 48, 575 40, 600 32 L600 165 L0 165 Z"
                fill="url(#activityFill)"
              />
              {/* Line */}
              <path
                d="M0 140 C60 110, 110 95, 170 112 C230 128, 280 76, 340 84 C400 92, 460 66, 510 56 C550 48, 575 40, 600 32"
                fill="none"
                stroke="var(--color-success)"
                strokeWidth="3"
                strokeLinecap="round"
              />
              {/* Highlight dot */}
              <circle
                cx="510"
                cy="56"
                r="6"
                fill="var(--color-success)"
                stroke="var(--color-surface)"
                strokeWidth="3"
              />
            </svg>
            <div className="mt-2 flex justify-between text-xs text-[var(--color-text-secondary)]">
              <span>{t('dec1')}</span>
              <span>{t('dec8')}</span>
              <span>{t('dec15')}</span>
              <span>{t('dec22')}</span>
              <span>{t('dec31')}</span>
            </div>
          </div>
        </section>

        <section
          id="recent"
          className="scroll-mt-20 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-xs)]"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[var(--color-text)]">
              {t('recentDocuments')}
            </h2>
            <Badge variant="outline">{t('sample')}</Badge>
          </div>
          <ul className="mt-4 divide-y divide-[var(--color-border)]">
            {recentDocs.map((doc) => (
              <li key={doc.title} className="flex items-center justify-between gap-3 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-sage-soft)] text-[var(--color-primary)]">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--color-text)]">
                      {doc.title}
                    </p>
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      {doc.time} · {doc.type}
                    </p>
                  </div>
                </div>
                <MoreHorizontal
                  className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]"
                  aria-hidden="true"
                />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
