import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { OpenMatchRadar } from '@/components/open-match-radar';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppJobsJobIdMatch');
  return { title: t('matchRadar') };
}

export default async function JobMatchPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<React.ReactElement> {
  const { jobId } = await params;
  return <OpenMatchRadar jobId={jobId} />;
}
