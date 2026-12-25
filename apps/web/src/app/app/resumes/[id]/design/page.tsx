import type { Metadata } from 'next';

import { ResumeDesigner } from '@/components/resume-designer';

export const metadata: Metadata = { title: 'Design Resume' };

export default async function ResumeDesignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  return <ResumeDesigner resumeId={id} />;
}
