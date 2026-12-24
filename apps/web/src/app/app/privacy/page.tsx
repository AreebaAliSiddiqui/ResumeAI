import type { Metadata } from 'next';

import { PrivacyContent } from '@/components/legal/privacy-content';

export const metadata: Metadata = {
  title: 'Privacy Policy (Draft)',
  alternates: { canonical: '/privacy' },
};

/** The public page's content inside the workspace, so signed-in users keep their place. */
export default function AppPrivacyPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <PrivacyContent />
    </div>
  );
}
