import type { Metadata } from 'next';
import { PartnersView } from '@/components/PartnersView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildPartnersJsonLd, SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute:
      'Julian Brunet (Julian Hyun Brunet) — Dossier FIS & Contact direct',
  },
  description:
    'Dossier vérifié de carrière alpine, LinkedIn, Instagram, TikTok et contact courriel direct (coach@jbrunet.com) pour Julian Brunet (Julian Hyun Brunet, FIS 6100596 — Entraîneur-chef U18 FIS Hommes au Club de Ski Mont Garceau).',
  keywords: [
    'Julian Brunet',
    'Julian Hyun Brunet',
    'contact Julian Brunet',
    'dossier FIS 6100596',
    'Club de Ski Mont Garceau',
    'partenaires ski alpin Québec',
  ],
  alternates: {
    canonical: '/fr/partenaires',
    languages: {
      fr: '/fr/partenaires',
      'fr-CA': '/fr/partenaires',
      en: '/partners',
      'x-default': '/partners',
    },
  },
  openGraph: {
    url: `${SITE_URL}/fr/partenaires`,
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    title: 'Julian Brunet — Dossier FIS vérifié & Contact direct',
    description:
      'Courriel direct (coach@jbrunet.com), réseaux officiels et dossier vérifié de carrière FIS pour Julian Brunet (FIS 6100596).',
    images: [
      {
        url: '/media/og/og-partners.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet — Partenaires, contact direct et dossier FIS vérifié',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-partners.png'],
  },
};

const PARTNERS_FR_JSONLD = buildPartnersJsonLd('fr');

export default function FrenchPartnersPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(PARTNERS_FR_JSONLD) }}
      />
      <SiteHeader routeLocale="fr" currentPath="/fr/partenaires" />
      <main id="start-gate" className="course-main">
        <PartnersView routeLocale="fr" />
        <SiteLegalFooter routeLocale="fr" />
      </main>
    </div>
  );
}
