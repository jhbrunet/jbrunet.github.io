import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/data/seoData';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/fr',
          '/fis-points-calculator',
          '/calculateur-points-fis',
          '/hub',
          '/fr/chrono',
          '/coaching',
          '/fr/coaching',
          '/partners',
          '/fr/partenaires',
          '/privacy',
          '/fr/confidentialite',
          '/terms',
          '/fr/conditions',
        ],
        disallow: ['/sig', '/sig/', '/api/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
