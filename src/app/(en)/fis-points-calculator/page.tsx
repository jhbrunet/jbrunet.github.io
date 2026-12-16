import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { FisCalculatorGuide } from '@/components/hub/FisCalculatorGuide';
import { FisCalculatorPageShell } from '@/components/hub/FisCalculatorPageShell';
import '@/styles/hub.css';
import { buildCalculatorJsonLd, CALC_GUIDE_COPY, SITE_URL } from '@/data/seoData';

const EN_CALC_META = CALC_GUIDE_COPY.en;
const EN_CALC_HEADER = {
  pageTag: EN_CALC_META.pageTag,
  h1: EN_CALC_META.h1,
  subtitle: EN_CALC_META.subtitle,
  liveCta: EN_CALC_META.liveCta,
  switchLocaleLabel: EN_CALC_META.switchLocaleLabel,
  switchLocaleHref: EN_CALC_META.switchLocaleHref,
  quickNavLabel: EN_CALC_META.quickNavLabel,
  quickLinks: EN_CALC_META.quickLinks,
};

export const metadata: Metadata = {
  title: {
    absolute: 'FIS Points Calculator (2026/27) — Alpine Ski Points | jbrunet',
  },
  description:
    'Free 2026/27 FIS alpine ski points calculator by Julian Brunet (FIS 6100596): compute exact FIS race points, race penalty (+8.00 adder & category floors), Run 2 target time, and Best-3 next-list simulator.',
  keywords: [
    'FIS points calculator',
    'FIS ski points calculator',
    'FIS ski points',
    'ski points calculator',
    'ski points',
    'FIS penalty calculator',
    'alpine FIS points',
    'FIS target time calculator',
    '2026/27 FIS points rules',
    'FIS Best-3 list simulator',
    'Julian Brunet',
    'jbrunet',
  ],
  alternates: {
    canonical: '/fis-points-calculator',
    languages: {
      en: '/fis-points-calculator',
      fr: '/calculateur-points-fis',
      'fr-CA': '/calculateur-points-fis',
      'x-default': '/fis-points-calculator',
    },
  },
  openGraph: {
    type: 'website',
    locale: 'en_CA',
    alternateLocale: ['fr_CA', 'fr_FR'],
    url: `${SITE_URL}/fis-points-calculator`,
    siteName: 'Julian Brunet',
    title: 'FIS Points Calculator (2026/27) — Alpine Ski Penalty & Target Time',
    description:
      'Free 2026/27 FIS alpine ski points calculator: exact race points, +8.00 penalty sandbox, Run 2 target time solver, and Best-3 next-list simulator.',
    images: [
      {
        url: '/media/og/og-hub.png',
        width: 1200,
        height: 630,
        alt: 'FIS Points Calculator (2026/27) by Julian Brunet — Alpine Penalty, Target Time & Best-3 Simulator',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FIS Points Calculator (2026/27) — Alpine Ski Penalty & Target Time',
    description:
      'Free 2026/27 FIS alpine ski points calculator: race points, +8.00 penalty sandbox, Run 2 target time, and Best-3 simulator.',
    images: ['/media/og/og-hub.png'],
  },
};

const CALCULATOR_EN_JSONLD = buildCalculatorJsonLd('en');

export default function FisPointsCalculatorPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(CALCULATOR_EN_JSONLD),
        }}
      />
      <SiteHeader routeLocale="en" currentPath="/fis-points-calculator" />
      <main id="start-gate" className="course-main hub-main">
        <FisCalculatorPageShell routeLocale="en" headerCopy={EN_CALC_HEADER} />
        <FisCalculatorGuide locale="en" />
        <SiteLegalFooter routeLocale="en" isToolRoute />
      </main>
    </div>
  );
}
