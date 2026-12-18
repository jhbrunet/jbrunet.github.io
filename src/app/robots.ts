import type { MetadataRoute } from 'next';
import {
  CANONICAL_PATHS,
  NON_INDEXABLE_PATHS,
  SITE_URL,
} from '@/lib/routes';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [...CANONICAL_PATHS],
        disallow: [...NON_INDEXABLE_PATHS],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
