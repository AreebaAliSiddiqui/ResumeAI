import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Database, Lock, ShieldCheck } from 'lucide-react';
import { Badge } from '@resumeai/ui';
import { ShieldLockIllustration } from '@/components/illustrations';

export function PrivacyContent(): React.ReactElement {
  const t = useTranslations('LegalPrivacyContent');
  return (
    <>
      <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[1fr_240px]">
        <div>
          <Badge variant="warning">{t('draftPendingOwnerReview')}</Badge>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-[var(--color-text)]">
            {t('privacyPolicy')}
          </h1>
          <p className="mt-3 text-base text-[var(--color-text-secondary)]">
            {t('yourPrivacyMattersToUsThis')}
          </p>
        </div>
        <div className="mx-auto w-52 md:w-full">
          <ShieldLockIllustration className="h-auto w-full" />
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            icon: Database,
            title: t('whatWeCollect'),
            body: t('uploadedResumesTargetJobDescriptionsAnd'),
          },
          {
            icon: Lock,
            title: t('howWeUseIt'),
            body: t('solelyToGenerateTailoredResumeOutput'),
          },
          {
            icon: ShieldCheck,
            title: t('yourRights'),
            body: t('accessExportOrDeleteYourStored'),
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

      <article className="mt-10 space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-sm leading-relaxed text-[var(--color-text-secondary)] sm:p-8">
        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            {t('n1ThirdPartyAiProcessing')}
          </h2>
          <p className="mt-2">{t('whenYouRunQuickTailorExtracted')}</p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            {t('n2InfrastructureStorage')}
          </h2>
          <p className="mt-2">{t('theProductionBackendIsConfiguredTo')}</p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            {t('n3ItemsToConfirmBeforeLaunch')}
          </h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>{t('confirmOfficialContactEmailAddressLegal')}</li>
            <li>{t('confirmFinalAiSubProcessorList')}</li>
            <li>{t('confirmRetentionPeriodForRawUploaded')}</li>
            <li>{t('confirmAnalyticsObservabilitySubProcessorsSentry')}</li>
          </ul>
        </section>
      </article>
    </>
  );
}
