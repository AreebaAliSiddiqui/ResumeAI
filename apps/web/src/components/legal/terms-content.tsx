import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { TermsDocumentIllustration } from '@/components/illustrations';
import { LegalSections, SupportLink, type LegalSection } from './legal-sections';

export function TermsContent({
  privacyHref = '/privacy',
}: {
  privacyHref?: string;
}): React.ReactElement {
  const t = useTranslations('LegalTermsContent');
  const tags = {
    mail: () => <SupportLink />,
    link: (chunks: React.ReactNode) => (
      <Link href={privacyHref} className="underline hover:text-[var(--color-primary)]">
        {chunks}
      </Link>
    ),
  };
  const sections: LegalSection[] = [
    {
      title: t('acceptance'),
      paragraphs: [t.rich('acceptanceText', tags)],
    },
    {
      title: t('service'),
      paragraphs: [t('serviceText')],
    },
    {
      title: t('account'),
      paragraphs: [t('accountText')],
    },
    {
      title: t('content'),
      paragraphs: [t('contentText')],
    },
    {
      title: t('ai'),
      paragraphs: [t('aiText')],
    },
    {
      title: t('use'),
      paragraphs: [t('useText')],
      points: [t('useIllegal'), t('useMalware'), t('useBypass'), t('useAutomated')],
    },
    {
      title: t('availability'),
      paragraphs: [t('availabilityText')],
    },
    {
      title: t('ending'),
      paragraphs: [t('endingText')],
    },
    {
      title: t('liability'),
      paragraphs: [t('liabilityText')],
    },
    {
      title: t('changes'),
      paragraphs: [t.rich('changesText', tags)],
    },
  ];
  return (
    <>
      <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[1fr_240px]">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight text-[var(--color-text)]">
            {t('termsOfService')}
          </h1>
          <p className="mt-3 text-base text-[var(--color-text-secondary)]">{t('intro')}</p>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{t('lastUpdated')}</p>
        </div>
        <div className="mx-auto w-52 md:w-full">
          <TermsDocumentIllustration className="h-auto w-full" />
        </div>
      </div>

      <LegalSections sections={sections} />
    </>
  );
}
