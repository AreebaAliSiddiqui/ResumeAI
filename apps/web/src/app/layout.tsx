import type { Metadata, Viewport } from 'next';
import { useLocale, useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import './globals.css';
import { AppProviders } from '@/components/providers';
import { clientMessages } from '@/i18n/client-messages';
import { I18nProvider } from '@/i18n/provider';
import { getSiteUrl } from '@/lib/siteUrl';

const siteUrl = getSiteUrl();

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('PageLayout');
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: t('tailorTailorYourDocumentsWithPrecision'),
      template: t('sTailor'),
    },
    description: t('uploadYourResumeAlignEveryBullet'),
    openGraph: {
      type: 'website',
      locale: 'en_US',
      url: '/',
      siteName: 'Tailor',
      title: t('tailorTailorYourDocumentsWithPrecision'),
      description: t('uploadYourResumeAlignEveryBullet2'),
    },
    twitter: {
      card: 'summary_large_image',
      title: t('tailorTailorYourDocumentsWithPrecision'),
      description: t('uploadYourResumeAlignEveryBullet2'),
    },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F3EB' },
    { media: '(prefers-color-scheme: dark)', color: '#101A16' },
  ],
};

const themeInitScript = `
(function() {
  try {
    var stored = window.localStorage.getItem('tailor-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = (stored === 'dark' || stored === 'light') ? stored : (prefersDark ? 'dark' : 'light');
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.dataset.theme = 'dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.dataset.theme = 'light';
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const t = useTranslations('PageLayout');
  const locale = useLocale();
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)] antialiased">
        <a href="#main-content" className="skip-link">
          {t('skipToMainContent')}
        </a>
        <I18nProvider locale={locale} messages={clientMessages.public}>
          <AppProviders>{children}</AppProviders>
        </I18nProvider>
      </body>
    </html>
  );
}
