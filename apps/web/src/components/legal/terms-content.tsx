import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Badge } from '@resumeai/ui';
import { TermsDocumentIllustration } from '@/components/illustrations';

export function TermsContent({
  privacyHref = '/privacy',
}: {
  privacyHref?: string;
}): React.ReactElement {
  const t = useTranslations('LegalTermsContent');
  return (
    <>
      <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[1fr_240px]">
        <div>
          <Badge variant="warning">{t('draftPendingOwnerReview')}</Badge>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-[var(--color-text)]">
            {t('termsOfService')}
          </h1>
          <p className="mt-3 text-base text-[var(--color-text-secondary)]">
            {t('pleaseReadTheseTermsCarefullyBy')}
          </p>
        </div>
        <div className="mx-auto w-52 md:w-full">
          <TermsDocumentIllustration className="h-auto w-full" />
        </div>
      </div>

      <article className="mt-10 space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-sm leading-relaxed text-[var(--color-text-secondary)] sm:p-8">
        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            {t('n1AcceptanceOfTerms')}
          </h2>
          <p className="mt-2">
            {t.rich('byAccessingOrUsingTailorYou', {
              link: (chunks) => (
                <Link href={privacyHref} className="underline hover:text-[var(--color-primary)]">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            {t('n2YourContentAiOutput')}
          </h2>
          <p className="mt-2">{t('youRetainOwnershipOfEveryResume')}</p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">{t('n3AcceptableUse')}</h2>
          <p className="mt-2">{t('youMayNotUploadMaliciousFiles')}</p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-[var(--color-text)]">
            {t('n4ItemsToConfirmBeforeLaunch')}
          </h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>{t('confirmGoverningLawVenueAndLegal')}</li>
            <li>{t('confirmLimitationOfLiabilityAndIndemnification')}</li>
            <li>{t('confirmOfficialSupportAndLegalNotice')}</li>
          </ul>
        </section>
      </article>
    </>
  );
}
