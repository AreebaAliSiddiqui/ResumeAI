import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { ResumeReview } from '@/components/resume-review';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppResumesId');
  return { title: t('reviewResume') };
}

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
