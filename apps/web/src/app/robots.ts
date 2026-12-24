import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/siteUrl';

const siteUrl = getSiteUrl();

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/privacy', '/terms'],
      disallow: ['/app', '/api/'],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
