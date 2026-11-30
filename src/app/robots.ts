import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/hub', '/shop', '/partners'],
        disallow: ['/sig', '/sig/', '/api/'],
      },
    ],
    sitemap: 'https://www.jbrunet.com/sitemap.xml',
    host: 'https://www.jbrunet.com',
  };
}
