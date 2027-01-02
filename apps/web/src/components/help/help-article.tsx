import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@resumeai/ui';

import { findGuide, HELP_GROUPS, HELP_GUIDES } from '@/lib/help';

export function guideParams(): { slug: string }[] {
  return HELP_GUIDES.map(({ slug }) => ({ slug }));
}

/** Both addresses of a guide name the public one as the original. */
export function guideMetadata(slug: string): Metadata {
  const guide = findGuide(slug);
  if (!guide) return {};
  return {
    title: guide.title,
    description: guide.summary,
    alternates: { canonical: `/help/${slug}` },
  };
}

export function HelpArticle({
  slug,
  basePath,
}: {
  slug: string;
  basePath: '/help' | '/app/help';
}): React.ReactElement {
  const t = useTranslations('HelpHelpArticle');
  const guide = findGuide(slug);
  if (!guide) notFound();
  const related = HELP_GUIDES.filter((item) => item.group === guide.group && item !== guide);
  const link =
    'font-medium text-[var(--color-primary)] underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]';
  return (
    <article className="max-w-2xl">
      <Link href={basePath} className={`text-sm ${link}`}>
        {t('allGuides')}
      </Link>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-[var(--color-text)]">
        {guide.title}
      </h1>
      <p className="mt-2 text-[var(--color-text-secondary)]">{guide.summary}</p>
      <ol className="mt-6 list-decimal space-y-3 pl-5 text-[var(--color-text)]">
        {guide.steps.map((step) => (
          <li key={step} className="pl-1">
            {step}
          </li>
        ))}
      </ol>
      {guide.notes ? (
        <section aria-labelledby="good-to-know" className="mt-6">
          <h2 id="good-to-know" className="text-lg font-semibold text-[var(--color-text)]">
            {t('goodToKnow')}
          </h2>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-[var(--color-text-secondary)]">
            {guide.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <Button asChild className="mt-8">
        <Link href={guide.href}>{t('tryItNow')}</Link>
      </Button>
      <nav
        aria-label={t('relatedGuides')}
        className="mt-10 border-t border-[var(--color-border)] pt-5"
      >
        <h2 className="text-sm font-semibold text-[var(--color-text)]">
          {t('moreAboutGroup', {
            group: HELP_GROUPS.find(({ id }) => id === guide.group)?.label ?? '',
          })}
        </h2>
        <ul className="mt-2 space-y-1.5 text-sm">
          {related.map((item) => (
            <li key={item.slug}>
              <Link href={`${basePath}/${item.slug}`} className={link}>
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </article>
  );
}
