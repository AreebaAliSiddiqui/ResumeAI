import { useTranslations } from 'next-intl';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '@resumeai/ui';

import type { TruthFlag } from '@/lib/tailor-runs-api';

type Verdict = 'passed' | 'blocked' | 'unverified';

export function TruthBadge({ status }: { status: Verdict }): React.ReactElement {
  const t = useTranslations('TruthVerdict');
  const passed = status === 'passed';
  const Icon = passed ? ShieldCheck : ShieldAlert;
  return (
    <Badge variant={passed ? 'success' : 'danger'}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {passed
        ? t('passedTruthGuard')
        : status === 'blocked'
          ? t('blockedByTruthGuard')
          : t('notChecked')}
    </Badge>
  );
}

/** Why a text cannot be used. */
export function TruthReasons({
  status,
  flags,
}: {
  status: Verdict;
  flags: TruthFlag[];
}): React.ReactElement | null {
  const t = useTranslations('TruthVerdict');
  if (status === 'passed') return null;
  if (status === 'unverified') {
    return (
      <p className="text-xs text-[var(--color-text-secondary)]">
        {t('truthGuardCouldNotCheckThis')}
      </p>
    );
  }
  return (
    <ul className="space-y-1 text-xs text-[var(--color-danger)]">
      {flags.map((flag) => (
        <li key={`${flag.kind}-${flag.value}`} className="[overflow-wrap:anywhere]">
          <strong>{flag.value}</strong>: {flag.reason}
        </li>
      ))}
    </ul>
  );
}
