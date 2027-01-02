'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Briefcase, FileText, MessagesSquare, Send } from 'lucide-react';
import { Button, Skeleton } from '@resumeai/ui';

import { listApplications } from '@/lib/applications-api';
import { activityByDay } from '@/lib/dashboard';
import { listJobs } from '@/lib/jobs-api';
import { listResumes } from '@/lib/resumes-api';

const CARD =
  'rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-xs)]';
const RECENT = 5;

function shortDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** The figures, activity and latest resumes of the signed-in person. */
export function DashboardOverview(): React.ReactElement {
  const t = useTranslations('DashboardOverview');
  // Other pages change these lists, so they are loaded again on every visit.
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: listResumes, staleTime: 0 });
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: () => listJobs(), staleTime: 0 });
  const applications = useQuery({
    queryKey: ['applications'],
    queryFn: listApplications,
    staleTime: 0,
  });
  const queries = [resumes, jobs, applications];

  if (!resumes.data || !jobs.data || !applications.data) {
    return queries.some((query) => query.isError) ? (
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-5`}>
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {t('couldNotLoadYourDashboard')}
        </p>
        <Button
          size="sm"
          variant="outline"
          loading={queries.some((query) => query.isFetching)}
          onClick={() => {
            for (const query of queries) if (query.isError) void query.refetch();
          }}
        >
          {t('tryAgain')}
        </Button>
      </div>
    ) : (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-32 rounded-[var(--radius-lg)]" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-[var(--radius-lg)]" />
      </div>
    );
  }

  const stats = [
    { label: t('resumes'), value: resumes.data.length, href: '/app/resumes', icon: FileText },
    { label: t('savedJobs'), value: jobs.data.length, href: '/app/jobs', icon: Briefcase },
    {
      label: t('applications'),
      value: applications.data.length,
      href: '/app/applications',
      icon: Send,
    },
    {
      label: t('interviewsAndOffers'),
      value: applications.data.filter((item) => ['interview', 'offer'].includes(item.status))
        .length,
      href: '/app/applications',
      icon: MessagesSquare,
    },
  ];
  const days = activityByDay(
    [...resumes.data, ...jobs.data, ...applications.data].map((item) => item.created_at),
  );
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const highest = Math.max(1, ...days.map((day) => day.count));
  const recent = [...resumes.data]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, RECENT);

  return (
    <div className="space-y-6">
      <section
        aria-label={t('yourFigures')}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {stats.map(({ label, value, href, icon: Icon }) => (
          <Link
            key={label}
            href={href}
            className={`${CARD} p-5 transition-colors hover:border-[var(--color-primary)]`}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-surface-2)] text-[var(--color-primary)]">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="mt-4 block text-xs font-medium text-[var(--color-text-secondary)]">
              {label}
            </span>
            <span className="mt-1 block text-3xl font-bold tracking-tight text-[var(--color-text)]">
              {value.toLocaleString()}
            </span>
          </Link>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section aria-labelledby="activity-heading" className={`${CARD} p-6`}>
          <h2 id="activity-heading" className="text-lg font-semibold text-[var(--color-text)]">
            {t('yourActivity')}
          </h2>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {t('addedInTheLast30Days', { count: total })}
          </p>
          <div aria-hidden="true" className="mt-6">
            <div className="flex h-40 items-end gap-1 border-b border-[var(--color-border)]">
              {days.map((day) => (
                <div
                  key={day.date.getTime()}
                  title={`${shortDate(day.date)}: ${day.count.toLocaleString()}`}
                  className="flex h-full flex-1 items-end"
                >
                  <div
                    className="w-full rounded-t-[2px] bg-[var(--color-primary)]"
                    style={{ height: `${String((day.count / highest) * 100)}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-xs text-[var(--color-text-secondary)]">
              {[days[0], days.at(-1)].map(
                (day) => day && <span key={day.date.getTime()}>{shortDate(day.date)}</span>,
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="recent-heading" className={`${CARD} p-6`}>
          <h2 id="recent-heading" className="text-lg font-semibold text-[var(--color-text)]">
            {t('recentResumes')}
          </h2>
          {recent.length === 0 ? (
            <div className="mt-4">
              <p className="text-sm text-[var(--color-text-secondary)]">{t('noResumesYet')}</p>
              <Button asChild size="sm" variant="outline" className="mt-3">
                <Link href="/app/resumes">{t('addAResume')}</Link>
              </Button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-[var(--color-border)]">
              {recent.map((resume) => (
                <li key={resume.id}>
                  <Link
                    href={`/app/resumes/${resume.id}`}
                    className="group flex items-center gap-3 py-3.5"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-sage-soft)] text-[var(--color-primary)]">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-[var(--color-text)] group-hover:underline">
                        {resume.title}
                      </span>
                      <span className="block text-xs text-[var(--color-text-secondary)]">
                        {t('changedOn', { date: shortDate(new Date(resume.updated_at)) })}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
