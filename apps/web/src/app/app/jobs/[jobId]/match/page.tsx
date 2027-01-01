import type { Metadata } from 'next';

import { OpenMatchRadar } from '@/components/open-match-radar';

export const metadata: Metadata = { title: 'Match Radar' };

export default async function JobMatchPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<React.ReactElement> {
  const { jobId } = await params;
  return <OpenMatchRadar jobId={jobId} />;
}
