import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { TimingRail } from '@/components/TimingRail';
import { HubShell } from '@/components/hub/HubShell';
import { buildHubJsonLd, HUB_SEO_FOOTER, SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'FIS Live Timing & Live Points Calculator | Julian Brunet',
  },
  description:
    'Live FIS alpine ski racing timing & real-time points calculator by Julian Brunet: track Live-Timing, FIS Live & FICR races, estimate live 2026/27 FIS penalties, Run 2 target times, and athlete lookup.',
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
  },
  openGraph: {
    url: `${SITE_URL}/hub`,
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

const HUB_JSONLD = buildHubJsonLd();

export default function HubPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(HUB_JSONLD) }}
      />
      <TimingRail />
      <main id="start-gate" className="course-main hub-main">
        <Suspense fallback={<div className="hub-container" />}>
          <HubShell />
        </Suspense>

        <section
          className="hub-container hub-seo-footer"
          aria-label={HUB_SEO_FOOTER.title}
        >
          <span className="fis-guide-kicker">{HUB_SEO_FOOTER.kicker}</span>
          <h2 className="fis-guide-h2">{HUB_SEO_FOOTER.title}</h2>
          <p className="fis-guide-body">{HUB_SEO_FOOTER.summary}</p>
          <div className="fis-guide-faq-list">
            {HUB_SEO_FOOTER.faqs.map((item) => (
              <details key={item.q} className="fis-guide-faq-item">
                <summary className="fis-guide-faq-q">{item.q}</summary>
                <p className="fis-guide-faq-a">{item.a}</p>
              </details>
            ))}
          </div>
          <nav className="fis-guide-links" aria-label="FIS tools and profile links">
            {HUB_SEO_FOOTER.links.map((lnk) => (
              <Link key={lnk.href} href={lnk.href} className="fis-guide-link">
                {lnk.label}
              </Link>
            ))}
          </nav>
        </section>
        <SiteLegalFooter isToolRoute />
      </main>
    </div>
  );
}
