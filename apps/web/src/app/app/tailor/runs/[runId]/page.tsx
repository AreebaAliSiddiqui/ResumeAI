import type { Metadata } from 'next';
import dynamic from 'next/dynamic';

const TailorRunReview = dynamic(
  () => import('@/components/tailor-run-review').then((m) => m.TailorRunReview),
  {
    loading: () => (
      <div className="mx-auto max-w-6xl p-4 sm:p-6 text-sm">Loading tailor review…</div>
    ),
  },
);

export const metadata: Metadata = { title: 'Tailor Diff Review' };

export default async function TailorRunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  return <TailorRunReview runId={runId} />;
}
