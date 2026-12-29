'use client';

import * as React from 'react';

import { listBullets, scoreBullets, type BulletStrength } from './bullets';
import { ResumeApiError, type ResumeDocument } from './resumes-api';

const SCORE_DELAY_MS = 600;

/** Scores the bullets on screen, a moment after the last change. Empty while not available. */
export function useBulletScores(
  doc: ResumeDocument | null,
  jobId: string,
  onJobMissing: () => void,
): Record<string, BulletStrength> {
  const [scores, setScores] = React.useState<Record<string, BulletStrength>>({});
  // A string, so that edits outside the bullets do not ask for new scores.
  const bullets = React.useMemo(
    () => JSON.stringify(doc ? listBullets(doc).map(({ id, text }) => ({ id, text })) : []),
    [doc],
  );

  React.useEffect(() => {
    const items = JSON.parse(bullets) as { id: string; text: string }[];
    if (!items.some((item) => item.text)) {
      setScores({});
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      scoreBullets(items, jobId, controller.signal).then(setScores, (err: unknown) => {
        if (controller.signal.aborted) return;
        // No score is better than one for an older text. Editing works without them.
        setScores({});
        // The job was deleted in another tab.
        if (jobId && err instanceof ResumeApiError && err.status === 404) onJobMissing();
      });
    }, SCORE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [bullets, jobId, onJobMissing]);

  return scores;
}
