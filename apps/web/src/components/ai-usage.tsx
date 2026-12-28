'use client';

import { useCallback, useEffect, useState } from 'react';

import { formatTime, getAiUsage, type AiUsage } from '@/lib/ai';

/** Today's AI runs, or null while loading, signed out, or when they cannot be loaded. */
export function useAiUsage(): { usage: AiUsage | null; refreshUsage: () => void } {
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [version, setVersion] = useState(0);
  const refreshUsage = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);

  useEffect(() => {
    let active = true;
    getAiUsage().then(
      (loaded) => {
        if (active) setUsage(loaded);
      },
      () => {
        // The server still enforces the limit, so the page works without the numbers.
        if (active) setUsage(null);
      },
    );
    return () => {
      active = false;
    };
  }, [version]);

  // New runs appear at the reset time without a reload.
  useEffect(() => {
    if (!usage) return;
    const delay = new Date(usage.resets_at).getTime() - Date.now() + 1000;
    const timer = setTimeout(refreshUsage, Math.max(delay, 60_000));
    return () => {
      clearTimeout(timer);
    };
  }, [usage, refreshUsage]);

  return { usage, refreshUsage };
}

/** Shows the runs that are left and when the count starts again. */
export function AiUsageNote({
  usage,
  whenEmpty = '',
}: {
  usage: AiUsage | null;
  whenEmpty?: string;
}): React.ReactElement | null {
  if (!usage) return null;
  const reset = `at ${formatTime(usage.resets_at)}`;
  return (
    <p className="text-xs text-[var(--color-text-secondary)]">
      {usage.remaining > 0
        ? `${String(usage.remaining)} of ${String(usage.limit)} AI runs left today. Resets ${reset}.`
        : `You have used all ${String(usage.limit)} AI runs for today. New runs start ${reset}. ${whenEmpty}`.trim()}
    </p>
  );
}
