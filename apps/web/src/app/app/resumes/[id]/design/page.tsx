import type { Metadata } from 'next';

import { getTranslations } from 'next-intl/server';
import { ResumeDesigner } from '@/components/resume-designer';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppResumesIdDesign');
  return { title: t('designResume') };
}

export default async function ResumeDesignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  return <ResumeDesigner resumeId={id} />;
}
