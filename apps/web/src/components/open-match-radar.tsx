'use client';

import { useTranslations } from 'next-intl';
import { Button, EmptyState, Skeleton } from '@resumeai/ui';
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';

import { FormMessage } from '@/components/form-message';
import { getJob, JobApiError } from '@/lib/jobs-api';
import { withReturnPath } from '@/lib/return-path';
import { listResumes, ResumeApiError } from '@/lib/resumes-api';

/** Match Radar compares a job with a resume, so this opens it in the one edited last. */
export function OpenMatchRadar({ jobId }: { jobId: string }): React.ReactElement {
  const t = useTranslations('OpenMatchRadar');
  const router = useRouter();
  const [state, setState] = React.useState<
    'loading' | 'no-resume' | 'no-job' | 'signed-out' | 'failed'
  >('loading');

  const open = React.useCallback(async (): Promise<void> => {
    setState('loading');
    try {
      // Match Radar would show another job in place of one that is not in the library.
      const [resumes] = await Promise.all([listResumes(), getJob(jobId)]);
      const latest = resumes
        .filter((resume) => !resume.is_archived)
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0];
      if (latest) {
        router.replace(`/app/resumes/${latest.id}?job=${encodeURIComponent(jobId)}`);
      } else {
        setState('no-resume');
      }
    } catch (err: unknown) {
      const status = err instanceof ResumeApiError || err instanceof JobApiError ? err.status : 0;
      if (status === 401) setState('signed-out');
      else if (err instanceof JobApiError && (status === 404 || status === 422)) setState('no-job');
      else setState('failed');
    }
  }, [jobId, router]);

  React.useEffect(() => {
    void open();
  }, [open]);

  if (state === 'loading') {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">{t('openingMatchRadar')}</span>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (state === 'no-resume') {
    return (
      <EmptyState
        icon={<FileText className="h-6 w-6" />}
        title={t('yourJobIsSaved')}
        description={t('matchRadarComparesItWithA')}
        action={
          <Button asChild>
            <Link href="/app/resumes">{t('addAResume')}</Link>
          </Button>
        }
      />
    );
  }
  if (state === 'no-job') {
    return (
      <EmptyState
        icon={<FileText className="h-6 w-6" />}
        title={t('thisJobIsNotInYour')}
        description={t('itWasDeletedOrTheFirefox')}
        action={
          <Button asChild>
            <Link href="/app/jobs">{t('openYourJobs')}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
        {t('matchRadar')}
      </h1>
      <FormMessage tone="error">
        {state === 'signed-out' ? t('signInToOpenMatchRadar') : t('couldNotOpenMatchRadarCheck')}
      </FormMessage>
      {state === 'signed-out' ? (
        <Button asChild>
          <Link href={withReturnPath('/sign-in', `/app/jobs/${encodeURIComponent(jobId)}/match`)}>
            {t('signIn')}
          </Link>
        </Button>
      ) : (
        <Button onClick={() => void open()}>{t('tryAgain')}</Button>
      )}
    </div>
  );
}
