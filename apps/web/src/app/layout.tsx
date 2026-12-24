import type { Metadata } from 'next';
import './globals.css';
import { AppProviders } from '@/components/providers';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tailor.example.com';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'Tailor — Tailor Your Documents with Precision',
    template: '%s · Tailor',
  },
  description:
    'Upload your resume, align every bullet to the target role with AI-powered precision, and export clean PDF and DOCX documents.',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: '/',
    siteName: 'Tailor',
    title: 'Tailor — Tailor Your Documents with Precision',
    description:
      'Upload your resume, align every bullet to the target role, and export clean PDF and DOCX documents.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tailor — Tailor Your Documents with Precision',
    description:
      'Upload your resume, align every bullet to the target role, and export clean PDF and DOCX documents.',
  },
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
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)] antialiased">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
