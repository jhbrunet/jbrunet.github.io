import type { Metadata } from 'next';
import { FisPillarGuideView } from '@/components/FisPillarGuideView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildGuideJsonLd, serializeJsonLd, SITE_URL } from '@/data/seoData';
import { buildClusterAlternates } from '@/lib/routes';
import '@/styles/guide.css';

export const metadata: Metadata = {
  title: {
    absolute: 'Guide des points FIS 2026/27 et transition U18 | Julian Brunet',
  },
  description:
    'Guide complet des points FIS ski alpin 2026/27 : 3 meilleurs résultats techniques (+20 %/+44 %), vitesse sur 2 résultats, additionneur +8,00 avant plancher (L0–L4), Z = 0,00, guide parents U18 Québec/Canada et sites de l’Est.',
  keywords: [
    'règles points FIS 2026/27',
    '3 meilleurs résultats FIS',
    'additionneur +8,00 FIS',
    'planchers pénalité FIS',
    'transition U18 FIS Québec',
    'sites course FIS Est du Canada',
    'Julian Brunet',
  ],
  alternates: buildClusterAlternates('guides', 'fr'),
  openGraph: {
    type: 'article',
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    url: `${SITE_URL}/fr/guides/points-fis-2026-27`,
    siteName: 'Julian Brunet',
    title: 'Guide des points FIS 2026/27 et transition U18',
    description:
      'Guide complet 2026/27 : 3 meilleurs résultats techniques (+20 %/+44 %), vitesse sur 2 résultats, +8,00 avant plancher, Z = 0,00, transition U18 Québec/Canada et sites de l’Est.',
    images: [
      {
        url: '/media/og/og-hub.png',
        width: 1200,
        height: 630,
        alt: 'Guide des points FIS 2026/27 et transition U18 — Julian Brunet',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Guide des points FIS 2026/27 et transition U18',
    description:
      'Technique 3 résultats (+20 %/+44 %), vitesse 2 résultats, +8,00 avant plancher, Z = 0,00, guide parents U18 Québec/Canada et sites FIS de l’Est.',
    images: ['/media/og/og-hub.png'],
  },
};

const GUIDE_FR_JSONLD = serializeJsonLd(buildGuideJsonLd('fr'));

export default function FisPointsGuideFrPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: GUIDE_FR_JSONLD }}
      />
      <SiteHeader routeLocale="fr" currentPath="/fr/guides/points-fis-2026-27" />
      <main id="start-gate" className="course-main">
        <FisPillarGuideView locale="fr" />
        <SiteLegalFooter routeLocale="fr" />
      </main>
    </div>
  );
}
