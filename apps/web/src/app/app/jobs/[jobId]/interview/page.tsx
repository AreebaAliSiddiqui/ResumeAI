import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { InterviewPrep } from '@/components/interview-prep';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppJobsJobIdInterview');
  return { title: t('interviewPrep') };
}

export default async function InterviewPrepPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<React.ReactElement> {
  const { jobId } = await params;
  return <InterviewPrep jobId={jobId} />;
}
