import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/data/seoData';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/fis-points-calculator',
          '/calculateur-points-fis',
          '/hub',
          '/shop',
          '/partners',
          '/privacy',
          '/confidentialite',
          '/terms',
          '/conditions',
        ],
        disallow: ['/sig', '/sig/', '/api/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
