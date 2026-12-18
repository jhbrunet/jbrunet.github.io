import type { MetadataRoute } from 'next';
import {
  buildClusterHreflangMap,
  CANONICAL_ROUTES,
} from '@/lib/routes';

export default function sitemap(): MetadataRoute.Sitemap {
  return CANONICAL_ROUTES.map((route) => ({
    url: route.url,
    lastModified: route.lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
    alternates: {
      languages: buildClusterHreflangMap(route.clusterId),
    },
  }));
}
