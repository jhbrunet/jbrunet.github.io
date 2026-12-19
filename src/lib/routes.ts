import type { Metadata } from 'next';
import type { Locale } from '@/data/runStore';

export const SITE_URL = 'https://www.jbrunet.com';

export function toAbsoluteUrl(path: string): string {
  return path === '/' ? SITE_URL : `${SITE_URL}${path}`;
}

export function toFragmentId(path: string, fragment: string): string {
  return `${SITE_URL}${path === '/' ? '/' : path}#${fragment}`;
}

export type CanonicalClusterId =
  | 'home'
  | 'calculator'
  | 'hub'
  | 'coaching'
  | 'partners'
  | 'privacy'
  | 'terms'
  | 'guides';

export type SitemapChangeFrequency =
  | 'always'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'never';

export interface RouteCluster {
  id: CanonicalClusterId;
  en: string;
  fr: string;
  xDefaultLocale: Locale;
  lastModified: string;
  changeFrequency: SitemapChangeFrequency;
  priority: Record<Locale, number>;
}

/**
 * Single source of truth for all 16 canonical EN/FR-CA routes (8 clusters: 7 core + 1 guides).
 * Static ISO `lastModified` dates preserve Next.js 16 Cache Components static prerendering.
 */
export const CANONICAL_ROUTE_CLUSTERS: readonly RouteCluster[] = [
  {
    id: 'home',
    en: '/',
    fr: '/fr',
    xDefaultLocale: 'en',
    lastModified: '2026-12-18',
    changeFrequency: 'weekly',
    priority: { en: 1.0, fr: 0.98 },
  },
  {
    id: 'calculator',
    en: '/fis-points-calculator',
    fr: '/calculateur-points-fis',
    xDefaultLocale: 'en',
    lastModified: '2026-12-18',
    changeFrequency: 'weekly',
    priority: { en: 0.98, fr: 0.96 },
  },
  {
    id: 'hub',
    en: '/hub',
    fr: '/fr/chrono',
    xDefaultLocale: 'en',
    lastModified: '2026-12-18',
    changeFrequency: 'daily',
    priority: { en: 0.95, fr: 0.93 },
  },
  {
    id: 'coaching',
    en: '/coaching',
    fr: '/fr/coaching',
    xDefaultLocale: 'en',
    lastModified: '2026-12-18',
    changeFrequency: 'weekly',
    priority: { en: 0.82, fr: 0.8 },
  },
  {
    id: 'partners',
    en: '/partners',
    fr: '/fr/partenaires',
    xDefaultLocale: 'en',
    lastModified: '2026-12-18',
    changeFrequency: 'monthly',
    priority: { en: 0.85, fr: 0.83 },
  },
  {
    id: 'privacy',
    en: '/privacy',
    fr: '/fr/confidentialite',
    xDefaultLocale: 'en',
    lastModified: '2026-12-18',
    changeFrequency: 'yearly',
    priority: { en: 0.4, fr: 0.4 },
  },
  {
    id: 'terms',
    en: '/terms',
    fr: '/fr/conditions',
    xDefaultLocale: 'en',
    lastModified: '2026-12-18',
    changeFrequency: 'yearly',
    priority: { en: 0.4, fr: 0.4 },
  },
  {
    id: 'guides',
    en: '/guides/fis-points-2026-27',
    fr: '/fr/guides/points-fis-2026-27',
    xDefaultLocale: 'en',
    lastModified: '2026-12-19',
    changeFrequency: 'monthly',
    priority: { en: 0.92, fr: 0.9 },
  },
] as const;

export const ROUTE_CLUSTERS_BY_ID: Record<CanonicalClusterId, RouteCluster> = {
  home: CANONICAL_ROUTE_CLUSTERS[0],
  calculator: CANONICAL_ROUTE_CLUSTERS[1],
  hub: CANONICAL_ROUTE_CLUSTERS[2],
  coaching: CANONICAL_ROUTE_CLUSTERS[3],
  partners: CANONICAL_ROUTE_CLUSTERS[4],
  privacy: CANONICAL_ROUTE_CLUSTERS[5],
  terms: CANONICAL_ROUTE_CLUSTERS[6],
  guides: CANONICAL_ROUTE_CLUSTERS[7],
};

export interface CanonicalRouteEntry {
  clusterId: CanonicalClusterId;
  locale: Locale;
  path: string;
  url: string;
  lastModified: string;
  changeFrequency: SitemapChangeFrequency;
  priority: number;
}

export const CANONICAL_ROUTES: readonly CanonicalRouteEntry[] =
  CANONICAL_ROUTE_CLUSTERS.flatMap((cluster) => [
    {
      clusterId: cluster.id,
      locale: 'en' as const,
      path: cluster.en,
      url: toAbsoluteUrl(cluster.en),
      lastModified: cluster.lastModified,
      changeFrequency: cluster.changeFrequency,
      priority: cluster.priority.en,
    },
    {
      clusterId: cluster.id,
      locale: 'fr' as const,
      path: cluster.fr,
      url: toAbsoluteUrl(cluster.fr),
      lastModified: cluster.lastModified,
      changeFrequency: cluster.changeFrequency,
      priority: cluster.priority.fr,
    },
  ]);

export const CANONICAL_PATHS: readonly string[] = CANONICAL_ROUTES.map(
  (route) => route.path
);

export const NON_INDEXABLE_PATHS = ['/api/', '/sig', '/sig/'] as const;

export function getClusterPath(
  clusterId: CanonicalClusterId,
  locale: Locale
): string {
  return ROUTE_CLUSTERS_BY_ID[clusterId][locale];
}

export type HreflangKey = 'en-CA' | 'en' | 'fr-CA' | 'fr' | 'x-default';

export function buildClusterHreflangMap(
  clusterId: CanonicalClusterId
): Record<HreflangKey, string> {
  const cluster = ROUTE_CLUSTERS_BY_ID[clusterId];
  const enUrl = toAbsoluteUrl(cluster.en);
  const frUrl = toAbsoluteUrl(cluster.fr);
  const xDefaultUrl = toAbsoluteUrl(cluster[cluster.xDefaultLocale]);

  return {
    'en-CA': enUrl,
    en: enUrl,
    'fr-CA': frUrl,
    fr: frUrl,
    'x-default': xDefaultUrl,
  };
}

export function buildClusterAlternates(
  clusterId: CanonicalClusterId,
  locale: Locale
): NonNullable<Metadata['alternates']> {
  const cluster = ROUTE_CLUSTERS_BY_ID[clusterId];
  return {
    canonical: toAbsoluteUrl(cluster[locale]),
    languages: buildClusterHreflangMap(clusterId),
  };
}
