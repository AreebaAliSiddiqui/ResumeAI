'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@resumeai/ui';

import { TOUR_STEPS } from '@/lib/tour';
import { isTourOpen, useOnboarding } from './provider';
import { SampleResumeButton } from './sample-resume-button';

/** Puts a ring around the sidebar link of the step. */
function usePointOut(href: string | undefined): void {
  React.useEffect(() => {
    if (!href) return;
    const links = document.querySelectorAll(`[data-tour="${href}"]`);
    links.forEach((link) => {
      link.setAttribute('data-tour-active', '');
    });
    return () => {
      links.forEach((link) => {
        link.removeAttribute('data-tour-active');
      });
    };
  }, [href]);
}

export function GuidedTour(): React.ReactElement | null {
  const t = useTranslations('OnboardingGuidedTour');
  const router = useRouter();
  const pathname = usePathname();
  const { state, change } = useOnboarding();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const moved = React.useRef(false);

  // The console is not part of the tour.
  const isOpen = isTourOpen(state) && !pathname.startsWith('/app/admin');
  const index = Math.min(state?.tour_step ?? 0, TOUR_STEPS.length - 1);
  const step = TOUR_STEPS[index];
  usePointOut(isOpen ? step?.href : undefined);

  React.useEffect(() => {
    // Opening by itself must not take the focus, but a button that was pressed is gone.
    if (moved.current) headingRef.current?.focus();
    moved.current = false;
  }, [index]);

  if (!isOpen || !step) return null;

  const isLast = index === TOUR_STEPS.length - 1;
  const goTo = (next: number): void => {
    moved.current = true;
    change({ tour_status: 'in_progress', tour_step: next });
    const href = TOUR_STEPS[next]?.href;
    if (href) router.push(href);
  };

  return (
    <section
      aria-labelledby="tour-heading"
      className="fixed inset-x-3 bottom-3 z-40 max-h-[70vh] overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-lg)] sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96"
    >
      <p className="text-xs font-medium text-[var(--color-text-secondary)]">
        {t('guidedTourStepIndexOfCount', { index: index + 1, count: TOUR_STEPS.length })}
      </p>
      <h2
        id="tour-heading"
        ref={headingRef}
        tabIndex={-1}
        className="mt-1 text-lg font-semibold text-[var(--color-text)] focus:outline-none"
      >
        {step.title}
      </h2>
      <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">{step.text}</p>
      {step.href === '/app/resumes' && pathname === step.href ? (
        <div className="mt-3">
          <SampleResumeButton size="sm" />
        </div>
      ) : null}
      {pathname === step.href ? null : (
        <Link
          href={step.href}
          className="mt-3 inline-block text-sm font-medium text-[var(--color-primary)] underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]"
        >
          {t('goToThisPage')}
        </Link>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {isLast ? null : (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  change({ tour_status: 'skipped' });
                }}
              >
                {t('skipTour')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  change({ tour_status: 'paused' });
                }}
              >
                {t('later')}
              </Button>
            </>
          )}
        </div>
        <div className="flex gap-2">
          {index > 0 ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                goTo(index - 1);
              }}
            >
              {t('back')}
            </Button>
          ) : null}
          <Button
            size="sm"
            onClick={() => {
              if (isLast) change({ tour_status: 'completed' });
              else goTo(index + 1);
            }}
          >
            {isLast ? t('finish') : index === 0 ? t('startTour') : t('next')}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Continues a tour that was put off, and otherwise starts it again. */
export function TourButton(): React.ReactElement | null {
  const t = useTranslations('OnboardingGuidedTour');
  const router = useRouter();
  const { state, change } = useOnboarding();
  if (!state || isTourOpen(state)) return null;
  const isPaused = state.tour_status === 'paused';
  return (
    <Button
      onClick={() => {
        const index = isPaused ? state.tour_step : 0;
        change({ tour_status: 'in_progress', tour_step: index });
        router.push(TOUR_STEPS[index]?.href ?? '/app');
      }}
    >
      {isPaused ? t('continueTheTour') : t('replayTheTour')}
    </Button>
  );
}
