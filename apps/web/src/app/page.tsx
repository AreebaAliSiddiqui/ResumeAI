import * as React from 'react';
import Link from 'next/link';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { ArrowRight, Download, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { Button } from '@resumeai/ui/button';
import { FaqAccordion } from '@/components/faq-accordion';
import { HeroVisual } from '@/components/hero-visual';
import { RobotIllustration } from '@/components/illustrations';
import { LandingFooter } from '@/components/landing-footer';
import { LandingNav } from '@/components/landing-nav';

const steps = [
  {
    icon: Upload,
    get title() {
      return translate('Page.upload');
    },
    get description() {
      return translate('Page.addYourExistingPdfOrDocx');
    },
    toneClass: 'bg-[var(--color-sage-soft)] text-[var(--color-primary)]',
  },
  {
    icon: Sparkles,
    title: 'Tailor',
    get description() {
      return translate('Page.alignEveryBulletPointToThe');
    },
    toneClass: 'bg-[var(--color-warning-soft)] text-[var(--color-copper-text)]',
  },
  {
    icon: Download,
    get title() {
      return translate('Page.download');
    },
    get description() {
      return translate('Page.exportCleanAtsFriendlyPdfAnd');
    },
    toneClass: 'bg-[var(--color-success-soft)] text-[var(--color-success)]',
  },
];

const faqs = [
  {
    id: 'security',
    get question() {
      return translate('Page.isMyDataSecure');
    },
    get answer() {
      return translate('Page.yesWeDesignEveryLayerWith');
    },
  },
  {
    id: 'free',
    get question() {
      return translate('Page.canIUseTailorForFree');
    },
    get answer() {
      return translate('Page.yesCoreUploadTailoringAndDocument');
    },
  },
  {
    id: 'file-types',
    get question() {
      return translate('Page.whatFileTypesAreSupported');
    },
    get answer() {
      return translate('Page.tailorSupportsPdfAndMicrosoftWord');
    },
  },
];

export default function LandingPage(): React.ReactElement {
  const t = useTranslations('Page');
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      <LandingNav />

      <main id="main-content" className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden py-14 sm:py-20 lg:py-24">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:gap-8 lg:px-8">
            <div className="max-w-xl">
              <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight text-[var(--color-text)] sm:text-5xl lg:text-[3.35rem]">
                {t('tailorYourDocumentsWith')}{' '}
                <span className="text-[var(--color-primary)]">{t('precision')}</span>
              </h1>
              <p className="mt-5 text-base leading-relaxed text-[var(--color-text-secondary)] sm:text-lg">
                {t('transformYourResumeBulletsForEvery')}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link href="/app">
                    {t('startWorkingFree')}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <a href="#how-it-works">{t('learnMore')}</a>
                </Button>
              </div>
            </div>

            <HeroVisual />
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="scroll-mt-20 py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-xl text-center">
              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-text)] sm:text-4xl">
                {t('howItWorks')}
              </h2>
              <p className="mt-2.5 text-base text-[var(--color-text-secondary)]">
                {t('getStartedInThreeSimpleSteps')}
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 items-stretch gap-6 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center md:gap-3">
              {steps.map((step, index) => {
                const Icon = step.icon;
                return (
                  <React.Fragment key={step.title}>
                    <article className="flex h-full items-start gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-sm)]">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-full)] ${step.toneClass}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-[var(--color-text)]">
                          {step.title}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                          {step.description}
                        </p>
                      </div>
                    </article>

                    {index < steps.length - 1 ? (
                      <div
                        aria-hidden="true"
                        className="hidden items-center justify-center text-[var(--color-text-secondary)] md:flex"
                      >
                        <ArrowRight className="h-5 w-5" />
                      </div>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </section>

        {/* Privacy Banner */}
        <section
          id="features"
          className="scroll-mt-20 relative overflow-hidden bg-[var(--color-forest)] py-12 text-[var(--color-forest-text)] sm:py-14"
        >
          <svg
            viewBox="0 0 1200 180"
            fill="none"
            preserveAspectRatio="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
          >
            <path
              d="M0 120C220 40 420 170 680 90C900 20 1050 110 1200 70V180H0V120Z"
              fill="#2E6B53"
            />
          </svg>
          <div className="relative z-10 mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-white/10 text-[var(--color-gold)]">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">{t('yourPrivacyOurPriority')}</h2>
                <p className="mt-1 text-sm text-[var(--color-forest-text-muted)] sm:text-base">
                  {t('yourDataStaysYoursWeNever')}
                </p>
              </div>
            </div>

            <Button
              asChild
              variant="outline"
              className="border-white/30 bg-[#FFFEFA] text-[#164534] hover:bg-[#ECEFE5]"
            >
              <Link href="/privacy">
                {t('learnMore')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-3xl font-bold tracking-tight text-[var(--color-text)] sm:text-4xl">
                  {t('faq')}
                </h2>
                <p className="mt-2 text-base text-[var(--color-text-secondary)]">
                  {t('findAnswersToCommonQuestions')}
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/privacy">
                  {t('readPrivacyDraft')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            <div className="mt-10 grid grid-cols-1 items-end gap-8 lg:grid-cols-[1fr_240px]">
              <FaqAccordion items={faqs} />

              <div className="mx-auto hidden w-[210px] lg:block">
                <RobotIllustration mood="happy" className="h-auto w-full" />
              </div>
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
