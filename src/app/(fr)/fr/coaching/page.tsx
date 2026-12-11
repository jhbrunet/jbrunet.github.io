import type { Metadata } from 'next';
import { ShopView } from '@/components/ShopView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildCoachingJsonLd, SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Coaching ski alpin & Stratégie FIS | Julian Brunet',
  },
  description:
    'Coaching privé de ski alpin autour du Mont Garceau, analyse vidéo GS/SL à distance et stratégie de points FIS 2026/27 avec Julian Brunet (Julian Hyun Brunet, FIS 6100596).',
  keywords: [
    'Julian Brunet coaching',
    'coaching ski alpin privé Québec',
    'stratégie points FIS',
    'coaching Mont Garceau',
    'analyse vidéo ski alpin',
    'Labo Alpin jbrunet',
  ],
  alternates: {
    canonical: '/fr/coaching',
    languages: {
      fr: '/fr/coaching',
      'fr-CA': '/fr/coaching',
      en: '/coaching',
      'x-default': '/coaching',
    },
  },
  openGraph: {
    url: `${SITE_URL}/fr/coaching`,
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    title: 'Coaching ski alpin & Stratégie FIS — Julian Brunet',
    description:
      'Coaching privé autour du Mont Garceau, revue vidéo GS/SL à distance et stratégie de points FIS 2026/27.',
    images: [
      {
        url: '/media/og/og-shop.png',
        width: 1200,
        height: 630,
        alt: 'Labo Alpin Julian Brunet — Coaching privé de ski alpin et stratégie FIS',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-shop.png'],
  },
};

const COACHING_FR_JSONLD = buildCoachingJsonLd('fr');

export default function FrenchCoachingPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(COACHING_FR_JSONLD) }}
      />
      <SiteHeader routeLocale="fr" currentPath="/fr/coaching" />
      <main id="start-gate" className="course-main">
        <ShopView routeLocale="fr" />
        <SiteLegalFooter routeLocale="fr" />
      </main>
    </div>
  );
}
