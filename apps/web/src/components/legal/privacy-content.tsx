import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Database, Lock, ShieldCheck } from 'lucide-react';
import { ShieldLockIllustration } from '@/components/illustrations';
import { LegalSections, SupportLink, type LegalSection } from './legal-sections';

export function PrivacyContent(): React.ReactElement {
  const t = useTranslations('LegalPrivacyContent');
  const tags = { mail: () => <SupportLink /> };
  const sections: LegalSection[] = [
    {
      title: t('whatWeCollect'),
      points: [t('accountData'), t('contentData'), t('technicalData'), t('feedbackData')],
    },
    {
      title: t('howWeUse'),
      paragraphs: [t('useText')],
    },
    {
      title: t('aiProcessing'),
      paragraphs: [t('aiText'), t('aiTraining')],
    },
    {
      title: t('whoHelps'),
      paragraphs: [t('servicesText')],
      points: [
        t('svcAws'),
        t('svcNeon'),
        t('svcSupabase'),
        t('svcBrevo'),
        t('svcCloudflare'),
        t('svcLogin'),
        t('svcAi'),
      ],
    },
    {
      title: t('transfers'),
      paragraphs: [t('transfersText')],
    },
    {
      title: t('retention'),
      points: [
        t('keepUploads'),
        t('keepExports'),
        t('keepTailor'),
        t('keepTrash'),
        t('keepAccount'),
        t('keepBackups'),
      ],
    },
    {
      title: t('sharing'),
      paragraphs: [t('sharingText')],
    },
    {
      title: t('cookies'),
      paragraphs: [t('cookiesText')],
    },
    {
      title: t('rights'),
      paragraphs: [t('rightsText')],
    },
    {
      title: t('security'),
      paragraphs: [t('securityText')],
    },
    {
      title: t('children'),
      paragraphs: [t('childrenText')],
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
            {t('privacyPolicy')}
          </h1>
          <p className="mt-3 text-base text-[var(--color-text-secondary)]">{t('intro')}</p>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{t('lastUpdated')}</p>
        </div>
        <div className="mx-auto w-52 md:w-full">
          <ShieldLockIllustration className="h-auto w-full" />
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            icon: Database,
            title: t('cardCollect'),
            body: t('cardCollectText'),
          },
          {
            icon: Lock,
            title: t('cardUse'),
            body: t('cardUseText'),
          },
          {
            icon: ShieldCheck,
            title: t('cardRights'),
            body: t('cardRightsText'),
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-sage-soft)] text-[var(--color-primary)]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-base font-semibold text-[var(--color-text)]">
                {card.title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                {card.body}
              </p>
            </div>
          );
        })}
      </div>

      <LegalSections sections={sections} />
    </>
  );
}
