'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@resumeai/ui';

import { TourButton } from './guided-tour';
import { useOnboarding } from './provider';
import { SampleResumeButton } from './sample-resume-button';

/** On the dashboard until the tour is finished or skipped. */
export function GettingStarted(): React.ReactElement | null {
  const t = useTranslations('OnboardingGettingStarted');
  const { state } = useOnboarding();
  if (!state || !['not_started', 'in_progress', 'paused'].includes(state.tour_status)) return null;
  return (
    <section
      aria-labelledby="getting-started"
      className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-xs)]"
    >
      <h2 id="getting-started" className="text-lg font-semibold text-[var(--color-text)]">
        {t('gettingStarted')}
      </h2>
      <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
        {t('newHereLookAroundWithA')}
      </p>
      <div className="mt-4 flex flex-wrap items-start gap-2">
        <TourButton />
        <SampleResumeButton />
        <Button asChild variant="ghost">
          <Link href="/app/help">{t('openTheHelpCentre')}</Link>
        </Button>
      </div>
    </section>
  );
}
