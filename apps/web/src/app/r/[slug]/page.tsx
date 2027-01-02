import * as React from 'react';
import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { Download, Lock } from 'lucide-react';
import { BrandLogo, Button, Input } from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import {
  fetchSharedResume,
  isBot,
  SHARE_COOKIE,
  type SharedResumeResult,
} from '@/lib/shared-resume';

interface SharedPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
}

const ERRORS: Record<string, string> = {
  get wrong() {
    return translate('PageRSlug.thatPasswordIsNotCorrectPlease');
  },
  get limited() {
    return translate('PageRSlug.tooManyAttemptsPleaseWait15');
  },
  get pdf() {
    return translate('PageRSlug.thePdfIsNotReadyYet');
  },
  get unavailable() {
    return translate('PageRSlug.somethingWentWrongPleaseTryAgain');
  },
};

// The metadata and the page share one request, so a visit counts once.
const loadPage = React.cache(async (slug: string): Promise<SharedResumeResult> => {
  const [requestHeaders, cookieStore] = await Promise.all([headers(), cookies()]);
  const visitor = { headers: requestHeaders, token: cookieStore.get(SHARE_COOKIE)?.value };
  const result = await fetchSharedResume(slug, visitor, !isBot(requestHeaders.get('user-agent')));
  if (result === null) notFound();
  return result;
});

export async function generateMetadata({ params }: SharedPageProps): Promise<Metadata> {
  const page = await loadPage((await params).slug);
  const name = page.locked ? '' : page.resume.name;
  const title = name
    ? translate('PageRSlug.nameResume', { name })
    : translate('PageRSlug.sharedResume');
  const description = page.locked
    ? translate('PageRSlug.thisResumeIsProtectedWithA')
    : page.resume.headline || translate('PageRSlug.aResumeSharedWithTailor');
  const indexed = !page.locked && page.resume.allow_indexing;
  return {
    title,
    description,
    robots: { index: indexed, follow: indexed },
    // The address is the only key to the page, so other sites must not learn it.
    referrer: 'same-origin',
    openGraph: { type: 'profile', title, description, siteName: 'Tailor' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

function PasswordForm({ slug, error }: { slug: string; error: string | undefined }) {
  const t = useTranslations('PageRSlug');
  return (
    <main id="main-content" className="flex flex-1 items-center justify-center px-4 pb-28">
      <form
        method="post"
        action={`/r/${slug}/unlock`}
        className="w-full max-w-sm space-y-4 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-md)]"
      >
        <Lock className="h-6 w-6 text-[var(--color-primary)]" aria-hidden="true" />
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">{t('thisResumeIsProtected')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {t('enterThePasswordYouGotFrom')}
          </p>
        </div>
        {error ? <FormMessage tone="error">{error}</FormMessage> : null}
        <div>
          <label htmlFor="share-password" className="mb-1.5 block text-sm font-medium">
            {t('password')}
          </label>
          <Input
            id="share-password"
            name="password"
            type="password"
            required
            maxLength={128}
            autoComplete="off"
          />
        </div>
        <Button type="submit" className="w-full">
          {t('openResume')}
        </Button>
      </form>
    </main>
  );
}

/** Works without JavaScript: the form and the download are plain HTML. */
export default async function SharedResumePage({
  params,
  searchParams,
}: SharedPageProps): Promise<React.ReactElement> {
  const t = await getTranslations('PageRSlug');
  const { slug } = await params;
  const page = await loadPage(slug);
  const { error: code } = await searchParams;
  const error = typeof code === 'string' ? ERRORS[code] : undefined;
  const fontBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-bg)]">
      <header className="mx-auto flex h-16 w-full max-w-[816px] items-center justify-between gap-3 px-4">
        <a href="/" aria-label={t('tailorHome')} className="rounded-[var(--radius-sm)]">
          <BrandLogo />
        </a>
        {page.locked ? null : (
          <Button asChild size="sm">
            <a href={`/r/${slug}/resume.pdf`} rel="nofollow">
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('downloadPdf')}
            </a>
          </Button>
        )}
      </header>
      {page.locked ? (
        <PasswordForm slug={slug} error={error} />
      ) : (
        <div className="mx-auto w-full max-w-[816px] flex-1 px-0 pb-12 sm:px-4">
          {error ? (
            <div className="mb-4 px-4 sm:px-0">
              <FormMessage tone="error">{error}</FormMessage>
            </div>
          ) : null}
          <style
            dangerouslySetInnerHTML={{
              __html: page.resume.css.replaceAll('url("/v1/', `url("${fontBase}/v1/`),
            }}
          />
          <div
            id="main-content"
            lang={page.resume.locale}
            className="shared-resume overflow-hidden border-y border-[var(--color-border)] shadow-[var(--shadow-md)] sm:rounded-[var(--radius-md)] sm:border"
            // The API escapes everything that users write, except for bold, italic and web links.
            dangerouslySetInnerHTML={{ __html: page.resume.html }}
          />
        </div>
      )}
    </div>
  );
}
