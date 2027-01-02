'use client';

import * as React from 'react';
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
  const [active, setActive] = React.useState<number | null>(null);
  const top = axisTop(Math.max(...days.map((day) => day.runs)));
  const shown = active === null ? undefined : days[active];
  const total = days.reduce((sum, day) => sum + day.runs, 0);
  return (
    <section aria-labelledby="runs-heading" className={CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 id="runs-heading" className="text-sm font-semibold text-[var(--color-text)]">
          AI runs per day
        </h3>
        <p className="min-h-4 text-xs text-[var(--color-text-secondary)]" aria-hidden="true">
          {shown ? (
            <>
              <strong className="text-[var(--color-text)]">{shown.runs} runs</strong> by{' '}
              {shown.active_users} {shown.active_users === 1 ? 'user' : 'users'} on{' '}
              {formatShortDay(shown.day)}
            </>
          ) : (
            'Days in UTC'
          )}
        </p>
      </div>
      <div
        role="img"
        aria-label={`Bar chart: ${String(total)} AI runs in the last ${String(days.length)} days. The table below has every day.`}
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
            <span>Today</span>
          </div>
        </div>
      </div>
      <details className="mt-3 text-xs text-[var(--color-text-secondary)]">
        <summary className="w-fit cursor-pointer rounded-[var(--radius-sm)] font-medium text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]">
          Show as table
        </summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Runs</th>
              <th scope="col">Users</th>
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
  const [days, setDays] = React.useState('30');
  const query = useQuery({
    queryKey: ['admin', 'usage', days],
    queryFn: () => getUsage(Number(days)),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeading title="Overview">Accounts and AI usage.</SectionHeading>
        <Filter
          label="Period"
          value={days}
          onChange={setDays}
          options={[7, 30, 90].map((count) => ({
            value: String(count),
            label: `Last ${String(count)} days`,
          }))}
        />
      </div>
      <Loaded query={query}>
        {(usage) => (
          <>
            <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Users" value={usage.users} note={`${String(usage.new_users)} new`} />
              <Stat label="Resumes" value={usage.resumes} />
              <Stat
                label="AI runs"
                value={usage.ai_runs}
                note={`By ${String(usage.ai_users)} users, up to ${String(usage.daily_limit)} a day each`}
              />
              <Stat
                label="Requests to AI providers"
                value={usage.llm_calls}
                note={`${usage.input_tokens.toLocaleString()} tokens in, ${usage.output_tokens.toLocaleString()} out`}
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
  healthy: { label: 'Healthy', variant: 'success' },
  degraded: { label: 'Degraded', variant: 'warning' },
  down: { label: 'Failing', variant: 'danger' },
  idle: { label: 'No recent requests', variant: 'default' },
  off: { label: 'Not configured', variant: 'outline' },
};

export function Providers(): React.ReactElement {
  const query = useQuery({
    queryKey: ['admin', 'providers'],
    queryFn: getProviders,
    refetchInterval: REFRESH_MS,
  });
  return (
    <div className="space-y-5">
      <SectionHeading title="AI providers">
        Health and latency from real requests in the last 24 hours, in the order they are tried.
        Above 10% failed requests a provider is degraded, above 50% it is failing.
      </SectionHeading>
      <Loaded query={query}>
        {({ providers }) =>
          providers.length === 0 ? (
            <Empty>No provider has a key, so AI features are off.</Empty>
          ) : (
            <DataTable
              label="AI providers"
              head={[
                'Provider',
                'Health',
                'Requests',
                'Failed',
                'Typical latency',
                'Slowest 5%',
                'Last success',
                'Last failure',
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
      <SectionHeading title="Job queue">
        Background work such as tailoring and exports. What users wrote is not shown here.
      </SectionHeading>
      <Loaded query={query}>
        {(queue) => {
          const statuses = [...new Set(queue.counts.map((row) => row.status))].sort();
          return (
            <>
              <p className="text-sm text-[var(--color-text)]">
                {queue.oldest_waiting_at
                  ? `The oldest waiting job is from ${formatTime(queue.oldest_waiting_at)}.`
                  : 'No job is waiting.'}
              </p>
              <ul aria-label="Jobs by type and status" className="flex flex-wrap gap-2">
                {queue.counts.map((row) => (
                  <li key={`${row.job_type}-${row.status}`}>
                    <Badge variant={row.status === 'failed' ? 'danger' : 'default'}>
                      {readableName(row.job_type)}, {row.status}: {row.count}
                    </Badge>
                  </li>
                ))}
              </ul>
              <Filter
                label="Status"
                value={status}
                onChange={(next) => {
                  setStatus(next);
                  setPage(0);
                }}
                options={[
                  { value: '', label: 'Every status' },
                  ...statuses.map((name) => ({ value: name, label: readableName(name) })),
                ]}
              />
              {queue.items.length === 0 ? (
                <Empty>No jobs here.</Empty>
              ) : (
                <DataTable label="Jobs" head={['Job', 'Status', 'Created', 'Changed', 'Error']}>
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
