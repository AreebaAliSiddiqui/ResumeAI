import type { Metadata } from 'next';

import { guideMetadata, guideParams, HelpArticle } from '@/components/help/help-article';

interface Props {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;
export const generateStaticParams = guideParams;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return guideMetadata((await params).slug);
}

export default async function GuidePage({ params }: Props) {
  return <HelpArticle slug={(await params).slug} basePath="/app/help" />;
}
