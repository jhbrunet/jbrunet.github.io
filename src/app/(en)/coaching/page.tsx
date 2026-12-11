import type { Metadata } from 'next';
import { ShopView } from '@/components/ShopView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildCoachingJsonLd, SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Alpine Ski Coaching & FIS Strategy | Julian Brunet',
  },
  description:
    'Private alpine ski coaching around Mont Garceau, remote GS/SL video line-geometry review, and 2026/27 FIS points strategy from Julian Brunet (Julian Hyun Brunet, FIS 6100596).',
  keywords: [
    'Julian Brunet coaching',
    'private alpine ski coaching Quebec',
    'FIS points strategy',
    'Mont Garceau ski coaching',
    'alpine ski video analysis',
    'jbrunet alpine lab',
  ],
  alternates: {
    canonical: '/coaching',
    languages: {
      en: '/coaching',
      fr: '/fr/coaching',
      'fr-CA': '/fr/coaching',
      'x-default': '/coaching',
    },
  },
  openGraph: {
    url: `${SITE_URL}/coaching`,
    locale: 'en_CA',
    alternateLocale: ['fr_CA'],
    title: 'Alpine Ski Coaching & FIS Strategy — Julian Brunet',
    description:
      'Private alpine coaching around Mont Garceau, remote GS/SL video review, and 2026/27 FIS points strategy — gauge interest anonymously or reach out directly.',
    images: [
      {
        url: '/media/og/og-shop.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet Alpine Lab — Private Ski Coaching & FIS Strategy',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-shop.png'],
  },
};

const COACHING_JSONLD = buildCoachingJsonLd('en');

export default function CoachingPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(COACHING_JSONLD) }}
      />
      <SiteHeader routeLocale="en" currentPath="/coaching" />
      <main id="start-gate" className="course-main">
        <ShopView routeLocale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}
