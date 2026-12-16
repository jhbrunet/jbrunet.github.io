import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { HubShell } from '@/components/hub/HubShell';
import { getInitialDailyRacesBoard } from '@/lib/server/dailyRaces';
import '@/styles/hub.css';
import {
  buildHubJsonLd,
  HUB_SEO_FOOTER_BY_LOCALE,
  SITE_URL,
} from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute:
      'Chronométrage FIS en direct & Calculateur de points | Julian Brunet',
  },
  description:
    'Salle de chronométrage ski alpin FIS en direct et calculateur de points temps réel par Julian Brunet : courses Alpine Canada Live, Live-Timing, FIS Live et VOLA USSA, estimation de pénalité 2026/27, temps cible 2e manche et recherche d’athlètes.',
  keywords: [
    'chronométrage FIS en direct',
    'points FIS en direct',
    'calculateur points FIS',
    'pénalité FIS 2026/27',
    'recherche athlète FIS',
    'ski alpin chronométrage',
    'Julian Brunet',
  ],
  alternates: {
    canonical: '/fr/chrono',
    languages: {
      fr: '/fr/chrono',
      'fr-CA': '/fr/chrono',
      en: '/hub',
      'x-default': '/hub',
    },
  },
  openGraph: {
    url: `${SITE_URL}/fr/chrono`,
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    title: 'Chronométrage FIS en direct & Points temps réel — Julian Brunet',
    description:
      'Télémétrie de courses FIS en direct, moteur de pénalité 2026/27 (+8,00), temps cible 2e manche et profils d’athlètes FIS.',
    images: [
      {
        url: '/media/og/og-hub.png',
        width: 1200,
        height: 630,
        alt: 'Salle Chrono FIS Julian Brunet — Chronométrage en direct et moteur de points FIS',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Chronométrage FIS en direct & Points temps réel — Julian Brunet',
    description:
      'Télémétrie de courses FIS en direct, moteur de pénalité 2026/27, temps cible 2e manche et recherche d’athlètes.',
    images: ['/media/og/og-hub.png'],
  },
};

const HUB_FR_JSONLD = buildHubJsonLd('fr');
const SEO_FOOTER = HUB_SEO_FOOTER_BY_LOCALE.fr;

export default async function FrenchHubPage() {
  const initialDailyBoard = await getInitialDailyRacesBoard();

  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(HUB_FR_JSONLD) }}
      />
      <SiteHeader routeLocale="fr" currentPath="/fr/chrono" />
      <main id="start-gate" className="course-main hub-main">
        <HubShell routeLocale="fr" initialDailyBoard={initialDailyBoard} />

        <section
          className="hub-container hub-seo-footer"
          aria-label={SEO_FOOTER.title}
        >
          <p className="fis-guide-kicker">{SEO_FOOTER.kicker}</p>{' '}
          <h2 className="fis-guide-h2">{SEO_FOOTER.title}</h2>{' '}
          <p className="fis-guide-body">{SEO_FOOTER.summary}</p>
          <div className="fis-guide-faq-list">
            {SEO_FOOTER.faqs.map((item) => (
              <details key={item.q} className="fis-guide-faq-item">
                <summary className="fis-guide-faq-q">{item.q}</summary>{' '}
                <p className="fis-guide-faq-a">{item.a}</p>
              </details>
            ))}
          </div>
          <nav
            className="fis-guide-links"
            aria-label="Outils FIS et liens du profil"
          >
            {SEO_FOOTER.links.map((lnk) => (
              <span key={lnk.href}>
                <Link href={lnk.href} prefetch={false} className="fis-guide-link">
                  {lnk.label}
                </Link>{' '}
              </span>
            ))}
          </nav>
        </section>
        <SiteLegalFooter routeLocale="fr" isToolRoute />
      </main>
    </div>
  );
}
