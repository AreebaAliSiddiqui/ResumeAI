import type { Metadata } from 'next';

import { JobLetters } from '@/components/job-letters';

export const metadata: Metadata = { title: 'Cover Letter & Messages' };

export default async function JobLettersPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<React.ReactElement> {
  const { jobId } = await params;
  return <JobLetters jobId={jobId} />;
}
