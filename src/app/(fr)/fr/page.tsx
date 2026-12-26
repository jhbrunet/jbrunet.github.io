import type { Metadata } from 'next';
// Before the components: StartGateHero's snow-hero.css has to load after this
import '@/styles/home.css';
import { EditorialDualityBand } from '@/components/EditorialDualityBand';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { StartGateHero } from '@/components/StartGateHero';
import { TheCourse } from '@/components/TheCourse';
import { U12ToU18ProgressionSection } from '@/components/U12ToU18ProgressionSection';
import {
  buildHomeJsonLd,
  serializeJsonLd,
  SITE_URL,
} from '@/data/seoData';
import { buildClusterAlternates } from '@/lib/routes';

export const metadata: Metadata = {
  title: {
    absolute:
      'Julian Brunet (Julian Hyun Brunet) — Entraîneur de ski alpin, FIS 6100596 & Outils FIS',
  },
  description:
    'Site officiel de Julian Brunet (Julian Hyun Brunet, CAN · FIS 6100596) : entraîneur-chef U18 FIS Hommes au Club de Ski Mont Garceau, ancien spécialiste de slalom géant d’Équipe du Québec (meilleure course 34,95 pts · Top 500 mondial), calculateur de points FIS 2026/27 et chronométrage en direct.',
  keywords: [
    'Julian Brunet',
    'Julian Hyun Brunet',
    'FIS 6100596',
    'Club de Ski Mont Garceau',
    'Équipe du Québec ski alpin',
    'calculateur points FIS',
    'chronométrage FIS en direct',
    'entraîneur ski alpin Québec',
  ],
  alternates: buildClusterAlternates('home', 'fr'),
  openGraph: {
    type: 'website',
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    url: `${SITE_URL}/fr`,
    title:
      'Julian Brunet (Julian Hyun Brunet) — Entraîneur de ski alpin & Salle Chrono FIS',
    description:
      'Entraîneur-chef U18 FIS Hommes au Club de Ski Mont Garceau, ancien athlète d’Équipe du Québec (34,95 pts GS) et créateur du calculateur de points FIS 2026/27.',
    images: [
      {
        url: '/media/og/og-home.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet — Entraîneur de ski alpin et créateur d’outils FIS',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Julian Brunet — Entraîneur de ski alpin & Salle Chrono FIS',
    description:
      'Entraîneur-chef U18 FIS Hommes au Mont Garceau, ancien spécialiste GS d’Équipe du Québec et créateur du calculateur de points FIS 2026/27.',
    images: ['/media/og/og-home.png'],
  },
};

const HOME_FR_JSONLD = serializeJsonLd(buildHomeJsonLd('fr'));

export default function FrenchHomePage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: HOME_FR_JSONLD }}
      />
      <SiteHeader routeLocale="fr" currentPath="/fr" />
      <main className="course-main vt-page-main">
        <StartGateHero routeLocale="fr" />
        <EditorialDualityBand routeLocale="fr" />
        <U12ToU18ProgressionSection routeLocale="fr" />
        <TheCourse routeLocale="fr" />
        <SiteLegalFooter routeLocale="fr" />
      </main>
    </div>
  );
}
