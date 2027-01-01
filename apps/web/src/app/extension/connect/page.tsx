import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { getTranslations } from 'next-intl/server';
import { AuthLayout } from '@/components/auth-layout';
import { ConnectExtension } from '@/components/connect-extension';
import { auth } from '@/lib/auth';
import { withReturnPath } from '@/lib/return-path';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageExtensionConnect');
  return {
    title: t('connectFirefox'),
    robots: { index: false },
    referrer: 'no-referrer',
  };
}

const BASE64URL_32 = /^[A-Za-z0-9_-]{43}$/;

export default async function ConnectExtensionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const t = await getTranslations('PageExtensionConnect');
  const { state, challenge } = await searchParams;
  if (
    typeof state !== 'string' ||
    typeof challenge !== 'string' ||
    !BASE64URL_32.test(state) ||
    !BASE64URL_32.test(challenge)
  ) {
    return (
      <AuthLayout>
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            {t('thisLinkIsNotComplete')}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {t('openTheJobPostingInFirefox')}
          </p>
        </div>
      </AuthLayout>
    );
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect(
      withReturnPath('/sign-in', `/extension/connect?state=${state}&challenge=${challenge}`),
    );
  }
  return (
    <AuthLayout>
      <ConnectExtension state={state} challenge={challenge} email={session.user.email} />
    </AuthLayout>
  );
}
