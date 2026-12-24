import type { Metadata } from 'next';

import { ResumeReview } from '@/components/resume-review';

export const metadata: Metadata = { title: 'Review Resume' };

export default async function ResumeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  return <ResumeReview resumeId={id} />;
}
