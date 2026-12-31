'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Skeleton } from '@resumeai/ui';

import { axisTop, formatDay, formatShortDay } from '@/lib/applications';
import { getApplicationStats, type ApplicationStats } from '@/lib/applications-api';

const CARD =
  'rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-xs)]';

function Weeks({ weeks }: { weeks: ApplicationStats['weeks'] }): React.ReactElement {
  const [active, setActive] = React.useState<number | null>(null);
  const top = axisTop(Math.max(...weeks.map((week) => week.applied)));
  const shown = active === null ? undefined : weeks[active];
  const total = weeks.reduce((sum, week) => sum + week.applied, 0);

  return (
    <section aria-labelledby="weeks-heading" className={CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="weeks-heading" className="text-sm font-semibold text-[var(--color-text)]">
          Applications sent per week
        </h2>
        <p className="min-h-4 text-xs text-[var(--color-text-secondary)]" aria-hidden="true">
          {shown ? (
            <>
              <strong className="text-[var(--color-text)]">{shown.applied} sent</strong>,{' '}
              {shown.responded} with a response, week of {formatShortDay(shown.week_start)}
            </>
          ) : (
            'Last 12 weeks'
          )}
        </p>
      </div>
      <div
        role="img"
        aria-label={`Bar chart: ${String(total)} applications sent in the last 12 weeks. The table below has every week.`}
        className="mt-4 flex gap-2"
      >
        <div className="flex h-32 w-6 shrink-0 flex-col justify-between text-right text-[11px] leading-none text-[var(--color-text-secondary)]">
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
            {weeks.map((week, index) => (
              <div
                key={week.week_start}
                data-week={week.week_start}
                onPointerEnter={() => {
                  setActive(index);
                }}
                onPointerDown={() => {
                  setActive(index);
                }}
                className="relative flex h-full flex-1 items-end justify-center px-px"
              >
                <div
                  className={`w-full max-w-6 rounded-t-[4px] bg-[var(--color-primary)] ${
                    active === null || active === index ? '' : 'opacity-50'
                  }`}
                  style={{ height: `${String((week.applied / top) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-[var(--color-text-secondary)]">
            <span>{formatShortDay(weeks[0]?.week_start ?? '')}</span>
            <span>This week</span>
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
              <th scope="col">Week of</th>
              <th scope="col">Sent</th>
              <th scope="col">With a response</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.week_start} className="border-t border-[var(--color-border)]">
                <th scope="row" className="py-1 font-normal">
                  {formatDay(week.week_start)}
                </th>
                <td className="tabular-nums">{week.applied}</td>
                <td className="tabular-nums">{week.responded}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

export function ApplicationStatsPanel({ timeZone }: { timeZone: string }): React.ReactElement {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['application-stats', timeZone],
    queryFn: () => getApplicationStats(timeZone),
  });

  if (!data) {
    return isError ? (
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          Could not load your statistics.
        </p>
        <Button size="sm" variant="outline" loading={isFetching} onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    ) : (
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Skeleton className="h-48 rounded-[var(--radius-lg)]" />
        <Skeleton className="h-48 rounded-[var(--radius-lg)]" />
      </div>
    );
  }

  const percent = data.response_rate === null ? null : Math.round(data.response_rate * 100);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <section aria-labelledby="sent-heading" className={CARD}>
          <h2 id="sent-heading" className="text-xs font-medium text-[var(--color-text-secondary)]">
            Applications sent
          </h2>
          <p className="mt-1 text-3xl font-bold tracking-tight text-[var(--color-text)]">
            {data.applied.toLocaleString()}
          </p>
        </section>
        <section aria-labelledby="rate-heading" className={CARD}>
          <h2 id="rate-heading" className="text-xs font-medium text-[var(--color-text-secondary)]">
            Response rate
          </h2>
          <p className="mt-1 text-3xl font-bold tracking-tight text-[var(--color-text)]">
            {percent === null ? 'No data yet' : `${String(percent)}%`}
          </p>
          <div
            aria-hidden="true"
            className="mt-3 h-2 overflow-hidden rounded-[var(--radius-full)] bg-[var(--color-sage-soft)]"
          >
            <div
              className="h-full rounded-[var(--radius-full)] bg-[var(--color-primary)]"
              style={{ width: `${String(percent ?? 0)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
            {percent === null
              ? 'Move an application to Applied to start.'
              : `${String(data.responded)} of ${String(data.applied)} reached an interview, an offer or a rejection.`}
          </p>
        </section>
      </div>
      <Weeks weeks={data.weeks} />
    </div>
  );
}
