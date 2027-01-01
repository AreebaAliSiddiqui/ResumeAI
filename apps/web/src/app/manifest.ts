import type { MetadataRoute } from 'next';

import { defaultLocale } from '@/i18n/locales';
import { messages } from '@/i18n/server-messages';

const text = messages.Manifest;

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/app',
    name: text.name,
    short_name: 'Tailor',
    description: text.description,
    lang: defaultLocale,
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#F5F3EB',
    theme_color: '#164534',
    categories: ['productivity', 'business'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: text.resumes, url: '/app/resumes' },
      { name: text.applications, url: '/app/applications' },
    ],
  };
}
