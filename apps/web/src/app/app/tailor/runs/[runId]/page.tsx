import type { Metadata } from 'next';
import dynamic from 'next/dynamic';
import { translate } from '@/i18n/translate';
import { getTranslations } from 'next-intl/server';

const TailorRunReview = dynamic(
  () => import('@/components/tailor-run-review').then((m) => m.TailorRunReview),
  {
    loading: () => (
      <div className="mx-auto max-w-6xl p-4 sm:p-6 text-sm">
        {translate('PageAppTailorRunsRunId.loadingTailorReview')}
      </div>
    ),
  },
);

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageAppTailorRunsRunId');
  return { title: t('tailorDiffReview') };
}

export default async function TailorRunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  return <TailorRunReview runId={runId} />;
}
