'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@resumeai/ui';

import { TourButton } from '@/components/onboarding/guided-tour';
import { useOnboarding } from '@/components/onboarding/provider';

/** Replays the tour and brings the tips back. */
export function HelpActions(): React.ReactElement | null {
  const t = useTranslations('HelpHelpActions');
  const { state, change } = useOnboarding();
  if (!state) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <TourButton />
      {state.dismissed_tips.length > 0 ? (
        <Button
          variant="outline"
          onClick={() => {
            change({ reset_tips: true });
          }}
        >
          {t('showTipsAgain')}
        </Button>
      ) : null}
    </div>
  );
}
