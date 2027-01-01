'use client';

import * as React from 'react';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Badge, type BadgeProps } from '@resumeai/ui';

import { formatLatency, formatTime, readableName } from '@/lib/admin';
import { getProviders, getQueue, getUsage, type Provider, type Usage } from '@/lib/admin-api';
import { axisTop, formatDay, formatShortDay } from '@/lib/applications';
import { CARD, DataTable, Empty, Filter, Loaded, Pager, SectionHeading } from './parts';

const REFRESH_MS = 30_000;

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className={CARD}>
      <dt className="text-xs font-medium text-[var(--color-text-secondary)]">{label}</dt>
      <dd className="mt-1 text-3xl font-bold tracking-tight text-[var(--color-text)]">
        {value.toLocaleString()}
      </dd>
      {note ? <dd className="mt-1 text-xs text-[var(--color-text-secondary)]">{note}</dd> : null}
    </div>
  );
}

function RunsPerDay({ days }: { days: Usage['days'] }): React.ReactElement {
  const t = useTranslations('AdminHealth');
  const [active, setActive] = React.useState<number | null>(null);
  const top = axisTop(Math.max(...days.map((day) => day.runs)));
  const shown = active === null ? undefined : days[active];
  const total = days.reduce((sum, day) => sum + day.runs, 0);
  return (
    <section aria-labelledby="runs-heading" className={CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 id="runs-heading" className="text-sm font-semibold text-[var(--color-text)]">
          {t('aiRunsPerDay')}
        </h3>
        <p className="min-h-4 text-xs text-[var(--color-text-secondary)]" aria-hidden="true">
          {shown ? (
            <>
              {t.rich('runsRunsByActiveusersActiveusersOn', {
                strong: (chunks) => <strong className="text-[var(--color-text)]">{chunks}</strong>,
                runs: shown.runs,
                activeUsers: shown.active_users,
                day: formatShortDay(shown.day),
              })}
            </>
          ) : (
            t('daysInUtc')
          )}
        </p>
      </div>
      <div
        role="img"
        aria-label={t('barChartTotalAiRunsIn', { total, count: days.length })}
        className="mt-4 flex gap-2"
      >
        <div className="flex h-32 w-8 shrink-0 flex-col justify-between text-right text-[11px] leading-none text-[var(--color-text-secondary)]">
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="relative flex h-32"
            onPointerLeave={() => {
              setActive(null);
            }}
          >
            {['top-0', 'top-1/2', 'bottom-0'].map((position) => (
              <div
                key={position}
                className={`absolute inset-x-0 h-px bg-[var(--color-border)] ${position}`}
              />
            ))}
            {days.map((day, index) => (
              <div
                key={day.day}
                onPointerEnter={() => {
                  setActive(index);
                }}
                onPointerDown={() => {
                  setActive(index);
                }}
                className="relative flex h-full min-w-0 flex-1 items-end justify-center px-px"
              >
                <div
                  className={`w-full max-w-6 rounded-t-[4px] bg-[var(--color-primary)] ${
                    active === null || active === index ? '' : 'opacity-50'
                  }`}
                  style={{ height: `${String((day.runs / top) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-[var(--color-text-secondary)]">
            <span>{formatShortDay(days[0]?.day ?? '')}</span>
            <span>{t('today')}</span>
          </div>
        </div>
      </div>
      <details className="mt-3 text-xs text-[var(--color-text-secondary)]">
        <summary className="w-fit cursor-pointer rounded-[var(--radius-sm)] font-medium text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]">
          {t('showAsTable')}
        </summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr>
              <th scope="col">{t('day')}</th>
              <th scope="col">{t('runs')}</th>
              <th scope="col">{t('users')}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.day} className="border-t border-[var(--color-border)]">
                <th scope="row" className="py-1 font-normal">
                  {formatDay(day.day)}
                </th>
                <td className="tabular-nums">{day.runs}</td>
                <td className="tabular-nums">{day.active_users}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

export function Overview(): React.ReactElement {
  const t = useTranslations('AdminHealth');
  const [days, setDays] = React.useState('30');
  const query = useQuery({
    queryKey: ['admin', 'usage', days],
    queryFn: () => getUsage(Number(days)),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeading title={t('overview')}>{t('accountsAndAiUsage')}</SectionHeading>
        <Filter
          label={t('period')}
          value={days}
          onChange={setDays}
          options={[7, 30, 90].map((count) => ({
            value: String(count),
            label: t('lastCountDays', { count }),
          }))}
        />
      </div>
      <Loaded query={query}>
        {(usage) => (
          <>
            <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat
                label={t('users')}
                value={usage.users}
                note={`${String(usage.new_users)} new`}
              />
              <Stat label={t('resumes')} value={usage.resumes} />
              <Stat
                label={t('aiRuns')}
                value={usage.ai_runs}
                note={t('byAiusersUsersUpToDailylimit', {
                  aiUsers: usage.ai_users,
                  dailyLimit: usage.daily_limit,
                })}
              />
              <Stat
                label={t('requestsToAiProviders')}
                value={usage.llm_calls}
                note={t('inputtokensTokensInOutputtokensOut', {
                  inputTokens: usage.input_tokens.toLocaleString(),
                  outputTokens: usage.output_tokens.toLocaleString(),
                })}
              />
            </dl>
            <RunsPerDay days={usage.days} />
          </>
        )}
      </Loaded>
    </div>
  );
}

const HEALTH: Record<Provider['health'], { label: string; variant: BadgeProps['variant'] }> = {
  healthy: {
    get label() {
      return translate('AdminHealth.healthy');
    },
    variant: 'success',
  },
  degraded: {
    get label() {
      return translate('AdminHealth.degraded');
    },
    variant: 'warning',
  },
  down: {
    get label() {
      return translate('AdminHealth.failing');
    },
    variant: 'danger',
  },
  idle: {
    get label() {
      return translate('AdminHealth.noRecentRequests');
    },
    variant: 'default',
  },
  off: {
    get label() {
      return translate('AdminHealth.notConfigured');
    },
    variant: 'outline',
  },
};

export function Providers(): React.ReactElement {
  const t = useTranslations('AdminHealth');
  const query = useQuery({
    queryKey: ['admin', 'providers'],
    queryFn: getProviders,
    refetchInterval: REFRESH_MS,
  });
  return (
    <div className="space-y-5">
      <SectionHeading title={t('aiProviders')}>
        {t('healthAndLatencyFromRealRequests')}
      </SectionHeading>
      <Loaded query={query}>
        {({ providers }) =>
          providers.length === 0 ? (
            <Empty>{t('noProviderHasAKeySo')}</Empty>
          ) : (
            <DataTable
              label={t('aiProviders')}
              head={[
                t('provider'),
                t('health'),
                t('requests'),
                t('failed'),
                t('typicalLatency'),
                t('slowest5'),
                t('lastSuccess'),
                t('lastFailure'),
              ]}
            >
              {providers.map((provider) => (
                <tr key={provider.provider}>
                  <th scope="row" className="align-top font-medium">
                    {readableName(provider.provider)}
                    <span className="block text-xs font-normal text-[var(--color-text-secondary)]">
                      {provider.models.join(', ')}
                    </span>
                  </th>
                  <td>
                    <Badge variant={HEALTH[provider.health].variant} className="whitespace-nowrap">
                      {HEALTH[provider.health].label}
                    </Badge>
                  </td>
                  <td className="tabular-nums">{provider.calls}</td>
                  <td className="tabular-nums">
                    {provider.failed_calls}
                    {Object.entries(provider.failures).map(([reason, count]) => (
                      <span
                        key={reason}
                        className="block whitespace-nowrap text-xs text-[var(--color-text-secondary)]"
                      >
                        {readableName(reason)}: {count}
                      </span>
                    ))}
                  </td>
                  <td className="whitespace-nowrap">{formatLatency(provider.latency_p50_ms)}</td>
                  <td className="whitespace-nowrap">{formatLatency(provider.latency_p95_ms)}</td>
                  <td className="whitespace-nowrap">{formatTime(provider.last_success_at)}</td>
                  <td className="whitespace-nowrap">{formatTime(provider.last_failure_at)}</td>
                </tr>
              ))}
            </DataTable>
          )
        }
      </Loaded>
    </div>
  );
}

export function JobQueue(): React.ReactElement {
  const t = useTranslations('AdminHealth');
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(0);
  const query = useQuery({
    queryKey: ['admin', 'queue', page, status],
    queryFn: () => getQueue(page, status),
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });
  return (
    <div className="space-y-5">
      <SectionHeading title={t('jobQueue')}>{t('backgroundWorkSuchAsTailoringAnd')}</SectionHeading>
      <Loaded query={query}>
        {(queue) => {
          const statuses = [...new Set(queue.counts.map((row) => row.status))].sort();
          return (
            <>
              <p className="text-sm text-[var(--color-text)]">
                {queue.oldest_waiting_at
                  ? t('theOldestWaitingJobIsFrom', {
                      oldestWaitingAt: formatTime(queue.oldest_waiting_at),
                    })
                  : t('noJobIsWaiting')}
              </p>
              <ul aria-label={t('jobsByTypeAndStatus')} className="flex flex-wrap gap-2">
                {queue.counts.map((row) => (
                  <li key={`${row.job_type}-${row.status}`}>
                    <Badge variant={row.status === 'failed' ? 'danger' : 'default'}>
                      {readableName(row.job_type)}, {row.status}: {row.count}
                    </Badge>
                  </li>
                ))}
              </ul>
              <Filter
                label={t('status')}
                value={status}
                onChange={(next) => {
                  setStatus(next);
                  setPage(0);
                }}
                options={[
                  { value: '', label: t('everyStatus') },
                  ...statuses.map((name) => ({ value: name, label: readableName(name) })),
                ]}
              />
              {queue.items.length === 0 ? (
                <Empty>{t('noJobsHere')}</Empty>
              ) : (
                <DataTable
                  label={t('jobs')}
                  head={[t('job'), t('status'), t('created'), t('changed'), t('error')]}
                >
                  {queue.items.map((job) => (
                    <tr key={job.id}>
                      <th scope="row" className="align-top font-medium">
                        {readableName(job.job_type)}
                        <span className="block font-mono text-xs font-normal text-[var(--color-text-secondary)]">
                          {job.id}
                        </span>
                      </th>
                      <td>{readableName(job.status)}</td>
                      <td className="whitespace-nowrap">{formatTime(job.created_at)}</td>
                      <td className="whitespace-nowrap">{formatTime(job.updated_at)}</td>
                      <td className="min-w-48 [overflow-wrap:anywhere]">{job.error_message}</td>
                    </tr>
                  ))}
                </DataTable>
              )}
              <Pager page={page} total={queue.total} onChange={setPage} />
            </>
          );
        }}
      </Loaded>
    </div>
  );
}
