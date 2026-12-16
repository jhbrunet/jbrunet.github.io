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
    absolute: 'FIS Live Timing & Live Points Calculator | Julian Brunet',
  },
  description:
    'Live FIS alpine ski racing timing & real-time points calculator by Julian Brunet: track Alpine Canada Live, Live-Timing, FIS Live & VOLA USSA races, estimate live 2026/27 FIS penalties, Run 2 target times, and athlete lookup.',
  keywords: [
    'FIS live timing',
    'FIS live points calculator',
    'alpine ski live timing',
    'FIS penalty estimator',
    'FIS athlete lookup',
    'chronométrage FIS en direct',
    'points FIS en direct',
    'Julian Brunet',
    'jbrunet',
  ],
  alternates: {
    canonical: '/hub',
    languages: {
      en: '/hub',
      fr: '/fr/chrono',
      'fr-CA': '/fr/chrono',
      'x-default': '/hub',
    },
  },
  openGraph: {
    url: `${SITE_URL}/hub`,
    locale: 'en_CA',
    alternateLocale: ['fr_CA'],
    title: 'FIS Live Timing & Live Points Calculator — Julian Brunet',
    description:
      'Live FIS alpine timing telemetry, real-time 2026/27 penalty engine, target time calculator, and athlete head-to-head lookup.',
    images: [
      {
        url: '/media/og/og-hub.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet FIS Timing Room — Live Race Telemetry & FIS Points Engine',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FIS Live Timing & Live Points Calculator — Julian Brunet',
    description:
      'Live FIS alpine timing telemetry, real-time 2026/27 penalty engine, Run 2 target time calculator, and athlete lookup.',
    images: ['/media/og/og-hub.png'],
  },
};

const HUB_JSONLD = buildHubJsonLd('en');
const SEO_FOOTER = HUB_SEO_FOOTER_BY_LOCALE.en;

export default async function HubPage() {
  const initialDailyBoard = await getInitialDailyRacesBoard();

  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(HUB_JSONLD) }}
      />
      <SiteHeader routeLocale="en" currentPath="/hub" />
      <main id="start-gate" className="course-main hub-main">
        <HubShell routeLocale="en" initialDailyBoard={initialDailyBoard} />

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
          <nav className="fis-guide-links" aria-label="FIS tools and profile links">
            {SEO_FOOTER.links.map((lnk) => (
              <span key={lnk.href}>
                <Link href={lnk.href} prefetch={false} className="fis-guide-link">
                  {lnk.label}
                </Link>{' '}
              </span>
            ))}
          </nav>
        </section>
        <SiteLegalFooter routeLocale="en" isToolRoute />
      </main>
    </div>
  );
}
