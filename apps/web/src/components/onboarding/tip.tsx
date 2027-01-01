'use client';

import * as React from 'react';
import Link from 'next/link';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { Lightbulb, X } from 'lucide-react';

import { isTourOpen, useOnboarding } from './provider';

const TIPS = {
  resumes: {
    get text() {
      return translate('OnboardingTip.keepOneMasterResumeWithEverything');
    },
    guide: 'versions',
  },
  jobs: {
    get text() {
      return translate('OnboardingTip.saveAJobFirstMatchRadar');
    },
    guide: 'match-radar',
  },
  tailor: {
    get text() {
      return translate('OnboardingTip.wantToDecideOnEveryChange');
    },
    guide: 'review-changes',
  },
  facts: {
    get text() {
      return translate('OnboardingTip.numbersMakeTheBestFactsHow');
    },
    guide: 'fact-bank',
  },
  applications: {
    get text() {
      return translate('OnboardingTip.setAFollowUpDateOn');
    },
    guide: 'reminders',
  },
} as const;

/** A hint about the page it is on. Once closed, it stays away on every device. */
export function Tip({ id }: { id: keyof typeof TIPS }): React.ReactElement | null {
  const t = useTranslations('OnboardingTip');
  const { state, change } = useOnboarding();
  if (!state || isTourOpen(state) || state.dismissed_tips.includes(id)) return null;
  const tip = TIPS[id];
  return (
    <aside
      aria-label={t('tip')}
      className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-sage-soft)] px-4 py-3 text-sm text-[var(--color-text)]"
    >
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        {tip.text}{' '}
        <Link href={`/app/help/${tip.guide}`} className="font-medium underline">
          {t('learnMore')}
        </Link>
      </p>
      <button
        type="button"
        aria-label={t('closeTip')}
        onClick={() => {
          change({ dismiss_tip: id });
        }}
        className="-m-1 cursor-pointer rounded-[var(--radius-sm)] p-1 focus-visible:outline-2 focus-visible:outline-[var(--color-focus-ring)]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </aside>
  );
}
