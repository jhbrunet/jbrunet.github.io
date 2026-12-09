import type { Metadata } from 'next';
import { ShopView } from '@/components/ShopView';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { TimingRail } from '@/components/TimingRail';
import { buildShopJsonLd, SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Alpine Lab — Ski Coaching & FIS Strategy | Julian Brunet',
  },
  description:
    'Anonymous interest voting board for private alpine ski coaching around Mont Garceau, remote GS/SL video line-geometry review, and 2026/27 FIS points strategy from Julian Brunet (Julian Hyun Brunet).',
  keywords: [
    'Julian Brunet coaching',
    'private alpine ski coaching Quebec',
    'FIS points strategy',
    'Mont Garceau ski coaching',
    'jbrunet alpine lab',
  ],
  alternates: {
    canonical: '/shop',
  },
  openGraph: {
    url: `${SITE_URL}/shop`,
    title: 'Alpine Lab — Private Ski Coaching & FIS Strategy — Julian Brunet',
    description:
      'Interested in private alpine coaching, video review, or 2026/27 FIS points strategy? Vote anonymously to gauge demand.',
    images: [
      {
        url: '/media/og/og-shop.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet Alpine Lab — Anonymous Coaching Interest Gauge',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-shop.png'],
  },
};

const SHOP_JSONLD = buildShopJsonLd();

export default function ShopPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(SHOP_JSONLD) }}
      />
      <TimingRail />
      <main id="start-gate" className="course-main">
        <ShopView />
        <SiteLegalFooter />
      </main>
    </div>
  );
}
