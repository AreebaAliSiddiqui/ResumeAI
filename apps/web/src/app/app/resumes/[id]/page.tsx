import type { Metadata } from 'next';

import { ResumeReview } from '@/components/resume-review';

export const metadata: Metadata = { title: 'Review Resume' };

export default async function ResumeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ job?: string | string[] }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  const { job } = await searchParams;
  return <ResumeReview resumeId={id} initialJobId={typeof job === 'string' ? job : ''} />;
}
