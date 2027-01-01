import type { MetadataRoute } from 'next';
import { HELP_GUIDES } from '@/lib/help';
import { getSiteUrl } from '@/lib/siteUrl';

const siteUrl = getSiteUrl();

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    {
      url: `${siteUrl}/`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${siteUrl}/privacy`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    {
      url: `${siteUrl}/terms`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    ...['', ...HELP_GUIDES.map((guide) => `/${guide.slug}`)].map((path) => ({
      url: `${siteUrl}/help${path}`,
      lastModified,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
    })),
  ];
}
