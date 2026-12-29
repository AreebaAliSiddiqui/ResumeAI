import type { Metadata } from 'next';

import { InterviewPrep } from '@/components/interview-prep';

export const metadata: Metadata = { title: 'Interview Prep' };

export default async function InterviewPrepPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<React.ReactElement> {
  const { jobId } = await params;
  return <InterviewPrep jobId={jobId} />;
}
