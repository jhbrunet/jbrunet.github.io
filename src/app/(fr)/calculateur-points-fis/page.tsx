import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { FisCalculatorGuide } from '@/components/hub/FisCalculatorGuide';
import { FisCalculatorPageShell } from '@/components/hub/FisCalculatorPageShell';
import '@/styles/hub.css';
import { buildCalculatorJsonLd, CALC_GUIDE_COPY, SITE_URL } from '@/data/seoData';

const FR_CALC_META = CALC_GUIDE_COPY.fr;
const FR_CALC_HEADER = {
  pageTag: FR_CALC_META.pageTag,
  h1: FR_CALC_META.h1,
  subtitle: FR_CALC_META.subtitle,
  liveCta: FR_CALC_META.liveCta,
  switchLocaleLabel: FR_CALC_META.switchLocaleLabel,
  switchLocaleHref: FR_CALC_META.switchLocaleHref,
  quickNavLabel: FR_CALC_META.quickNavLabel,
  quickLinks: FR_CALC_META.quickLinks,
};

export const metadata: Metadata = {
  title: {
    absolute: 'Calculateur de Points FIS (2026/27) — Ski Alpin | jbrunet',
  },
  description:
    'Calculateur gratuit de points FIS ski alpin 2026/27 par Julian Brunet (FIS 6100596) : calcul exact des points de course, pénalité FIS (+8,00 et planchers), temps cible 2e manche et simulateur liste (3 meilleurs résultats).',
  keywords: [
    'calculateur points FIS',
    'calculateur de points FIS',
    'calcul points FIS',
    'points FIS ski alpin',
    'points ski',
    'calculateur points ski',
    'calculateur pénalité FIS',
    'pénalité FIS 2026/27',
    'temps cible points FIS',
    'simulateur liste FIS 3 meilleurs résultats',
    'Julian Brunet',
    'Julian Hyun Brunet',
    'jbrunet',
  ],
  alternates: {
    canonical: '/calculateur-points-fis',
    languages: {
      fr: '/calculateur-points-fis',
      'fr-CA': '/calculateur-points-fis',
      en: '/fis-points-calculator',
      'en-CA': '/fis-points-calculator',
      'x-default': '/fis-points-calculator',
    },
  },
  openGraph: {
    type: 'website',
    locale: 'fr_CA',
    alternateLocale: ['en_CA', 'fr_FR'],
    url: `${SITE_URL}/calculateur-points-fis`,
    siteName: 'Julian Brunet',
    title: 'Calculateur de Points FIS (2026/27) — Pénalité & Temps Cible Ski Alpin',
    description:
      'Calculateur gratuit de points FIS ski alpin 2026/27 : points de course, pénalité (+8,00), temps cible en 2e manche et simulateur de liste (3 meilleurs résultats).',
    images: [
      {
        url: '/media/og/og-hub.png',
        width: 1200,
        height: 630,
        alt: 'Calculateur de points FIS (2026/27) par Julian Brunet — Ski Alpin',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Calculateur de Points FIS (2026/27) — Ski Alpin',
    description:
      'Calculateur gratuit de points FIS ski alpin 2026/27 : points de course, pénalité (+8,00), temps cible 2e manche et simulateur des 3 meilleurs résultats.',
    images: ['/media/og/og-hub.png'],
  },
};

const CALCULATOR_FR_JSONLD = buildCalculatorJsonLd('fr');

export default function CalculateurPointsFisPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(CALCULATOR_FR_JSONLD),
        }}
      />
      <SiteHeader routeLocale="fr" currentPath="/calculateur-points-fis" />
      <main id="start-gate" className="course-main hub-main">
        <FisCalculatorPageShell routeLocale="fr" headerCopy={FR_CALC_HEADER} />
        <FisCalculatorGuide locale="fr" />
        <SiteLegalFooter routeLocale="fr" isToolRoute />
      </main>
    </div>
  );
}
