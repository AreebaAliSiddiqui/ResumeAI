'use client';

import * as React from 'react';
import Link from 'next/link';
import { Lightbulb, X } from 'lucide-react';

import { isTourOpen, useOnboarding } from './provider';

const TIPS = {
  resumes: {
    text: 'Keep one master resume with everything in it, and tailor it for each job.',
    guide: 'versions',
  },
  jobs: {
    text: 'Save a job first. Match Radar, letters and interview prep all start from it.',
    guide: 'match-radar',
  },
  tailor: {
    text: 'Want to decide on every change yourself? Use a tailor run with a review instead.',
    guide: 'review-changes',
  },
  facts: {
    text: 'Numbers make the best facts: how many, how much faster, how often.',
    guide: 'fact-bank',
  },
  applications: {
    text: 'Set a follow-up date on a card, and you get a reminder that morning.',
    guide: 'reminders',
  },
} as const;

/** A hint about the page it is on. Once closed, it stays away on every device. */
export function Tip({ id }: { id: keyof typeof TIPS }): React.ReactElement | null {
  const { state, change } = useOnboarding();
  if (!state || isTourOpen(state) || state.dismissed_tips.includes(id)) return null;
  const tip = TIPS[id];
  return (
    <aside
      aria-label="Tip"
      className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-sage-soft)] px-4 py-3 text-sm text-[var(--color-text)]"
    >
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        {tip.text}{' '}
        <Link href={`/app/help/${tip.guide}`} className="font-medium underline">
          Learn more
        </Link>
      </p>
      <button
        type="button"
        aria-label="Close tip"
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
