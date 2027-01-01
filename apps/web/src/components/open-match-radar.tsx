'use client';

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
        <span className="sr-only">Opening Match Radar</span>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (state === 'no-resume') {
    return (
      <EmptyState
        icon={<FileText className="h-6 w-6" />}
        title="Your job is saved"
        description="Match Radar compares it with a resume. Add your first resume to see the match."
        action={
          <Button asChild>
            <Link href="/app/resumes">Add a resume</Link>
          </Button>
        }
      />
    );
  }
  if (state === 'no-job') {
    return (
      <EmptyState
        icon={<FileText className="h-6 w-6" />}
        title="This job is not in your library"
        description="It was deleted, or the Firefox extension is connected to another account. To change the account, choose Disconnect this browser in the extension and connect it again."
        action={
          <Button asChild>
            <Link href="/app/jobs">Open your jobs</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
        Match Radar
      </h1>
      <FormMessage tone="error">
        {state === 'signed-out'
          ? 'Sign in to open Match Radar.'
          : 'Could not open Match Radar. Check your connection and try again.'}
      </FormMessage>
      {state === 'signed-out' ? (
        <Button asChild>
          <Link href={withReturnPath('/sign-in', `/app/jobs/${encodeURIComponent(jobId)}/match`)}>
            Sign In
          </Link>
        </Button>
      ) : (
        <Button onClick={() => void open()}>Try again</Button>
      )}
    </div>
  );
}
