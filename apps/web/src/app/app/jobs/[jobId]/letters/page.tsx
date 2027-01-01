import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { JobLetters } from '@/components/job-letters';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppJobsJobIdLetters');
  return { title: t('coverLetterMessages') };
}

export default async function JobLettersPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<React.ReactElement> {
  const { jobId } = await params;
  return <JobLetters jobId={jobId} />;
}
