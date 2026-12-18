import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/data/seoData';

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = '2026-12-17';

  return [
    {
      url: `${SITE_URL}/`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 1.0,
      alternates: {
        languages: {
          en: `${SITE_URL}/`,
          'en-CA': `${SITE_URL}/`,
          fr: `${SITE_URL}/fr`,
          'fr-CA': `${SITE_URL}/fr`,
          'x-default': `${SITE_URL}/`,
        },
      },
    },
    {
      url: `${SITE_URL}/fr`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.98,
      alternates: {
        languages: {
          fr: `${SITE_URL}/fr`,
          'fr-CA': `${SITE_URL}/fr`,
          en: `${SITE_URL}/`,
          'en-CA': `${SITE_URL}/`,
          'x-default': `${SITE_URL}/`,
        },
      },
    },
    {
      url: `${SITE_URL}/fis-points-calculator`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.98,
      alternates: {
        languages: {
          en: `${SITE_URL}/fis-points-calculator`,
          'en-CA': `${SITE_URL}/fis-points-calculator`,
          fr: `${SITE_URL}/calculateur-points-fis`,
          'fr-CA': `${SITE_URL}/calculateur-points-fis`,
          'x-default': `${SITE_URL}/fis-points-calculator`,
        },
      },
    },
    {
      url: `${SITE_URL}/calculateur-points-fis`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.96,
      alternates: {
        languages: {
          fr: `${SITE_URL}/calculateur-points-fis`,
          'fr-CA': `${SITE_URL}/calculateur-points-fis`,
          en: `${SITE_URL}/fis-points-calculator`,
          'en-CA': `${SITE_URL}/fis-points-calculator`,
          'x-default': `${SITE_URL}/fis-points-calculator`,
        },
      },
    },
    {
      url: `${SITE_URL}/hub`,
      lastModified,
      changeFrequency: 'daily',
      priority: 0.95,
      alternates: {
        languages: {
          en: `${SITE_URL}/hub`,
          'en-CA': `${SITE_URL}/hub`,
          fr: `${SITE_URL}/fr/chrono`,
          'fr-CA': `${SITE_URL}/fr/chrono`,
          'x-default': `${SITE_URL}/hub`,
        },
      },
    },
    {
      url: `${SITE_URL}/fr/chrono`,
      lastModified,
      changeFrequency: 'daily',
      priority: 0.93,
      alternates: {
        languages: {
          fr: `${SITE_URL}/fr/chrono`,
          'fr-CA': `${SITE_URL}/fr/chrono`,
          en: `${SITE_URL}/hub`,
          'en-CA': `${SITE_URL}/hub`,
          'x-default': `${SITE_URL}/hub`,
        },
      },
    },
    {
      url: `${SITE_URL}/partners`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
      alternates: {
        languages: {
          en: `${SITE_URL}/partners`,
          'en-CA': `${SITE_URL}/partners`,
          fr: `${SITE_URL}/fr/partenaires`,
          'fr-CA': `${SITE_URL}/fr/partenaires`,
          'x-default': `${SITE_URL}/partners`,
        },
      },
    },
    {
      url: `${SITE_URL}/fr/partenaires`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.83,
      alternates: {
        languages: {
          fr: `${SITE_URL}/fr/partenaires`,
          'fr-CA': `${SITE_URL}/fr/partenaires`,
          en: `${SITE_URL}/partners`,
          'en-CA': `${SITE_URL}/partners`,
          'x-default': `${SITE_URL}/partners`,
        },
      },
    },
    {
      url: `${SITE_URL}/coaching`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.82,
      alternates: {
        languages: {
          en: `${SITE_URL}/coaching`,
          'en-CA': `${SITE_URL}/coaching`,
          fr: `${SITE_URL}/fr/coaching`,
          'fr-CA': `${SITE_URL}/fr/coaching`,
          'x-default': `${SITE_URL}/coaching`,
        },
      },
    },
    {
      url: `${SITE_URL}/fr/coaching`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.8,
      alternates: {
        languages: {
          fr: `${SITE_URL}/fr/coaching`,
          'fr-CA': `${SITE_URL}/fr/coaching`,
          en: `${SITE_URL}/coaching`,
          'en-CA': `${SITE_URL}/coaching`,
          'x-default': `${SITE_URL}/coaching`,
        },
      },
    },
    {
      url: `${SITE_URL}/privacy`,
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.4,
      alternates: {
        languages: {
          en: `${SITE_URL}/privacy`,
          'en-CA': `${SITE_URL}/privacy`,
          fr: `${SITE_URL}/fr/confidentialite`,
          'fr-CA': `${SITE_URL}/fr/confidentialite`,
          'x-default': `${SITE_URL}/privacy`,
        },
      },
    },
    {
      url: `${SITE_URL}/fr/confidentialite`,
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.4,
      alternates: {
        languages: {
          fr: `${SITE_URL}/fr/confidentialite`,
          'fr-CA': `${SITE_URL}/fr/confidentialite`,
          en: `${SITE_URL}/privacy`,
          'en-CA': `${SITE_URL}/privacy`,
          'x-default': `${SITE_URL}/privacy`,
        },
      },
    },
    {
      url: `${SITE_URL}/terms`,
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.4,
      alternates: {
        languages: {
          en: `${SITE_URL}/terms`,
          'en-CA': `${SITE_URL}/terms`,
          fr: `${SITE_URL}/fr/conditions`,
          'fr-CA': `${SITE_URL}/fr/conditions`,
          'x-default': `${SITE_URL}/terms`,
        },
      },
    },
    {
      url: `${SITE_URL}/fr/conditions`,
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.4,
      alternates: {
        languages: {
          fr: `${SITE_URL}/fr/conditions`,
          'fr-CA': `${SITE_URL}/fr/conditions`,
          en: `${SITE_URL}/terms`,
          'en-CA': `${SITE_URL}/terms`,
          'x-default': `${SITE_URL}/terms`,
        },
      },
    },
  ];
}
