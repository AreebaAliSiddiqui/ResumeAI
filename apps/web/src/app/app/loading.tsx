import { useTranslations } from 'next-intl';
import { Skeleton } from '@resumeai/ui';

export default function WorkspaceLoading() {
  const t = useTranslations('PageAppLoading');
  return (
    <div role="status" className="mx-auto max-w-5xl space-y-6">
      <span className="sr-only">{t('loadingPage')}</span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-10 w-full" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-56" />
    </div>
  );
}
