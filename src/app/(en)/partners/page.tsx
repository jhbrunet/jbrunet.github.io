import type { Metadata } from 'next';
import { PartnersView } from '@/components/PartnersView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildPartnersJsonLd, SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Julian Brunet (Julian Hyun Brunet) — FIS Dossier & Contact',
  },
  description:
    'Official verified alpine career dossier, LinkedIn, Instagram, TikTok, and direct email contact (coach@jbrunet.com) for Julian Brunet (Julian Hyun Brunet, FIS 6100596 — Head Coach, U18 FIS Men at Club de Ski Mont Garceau).',
  keywords: [
    'Julian Brunet',
    'Julian Hyun Brunet',
    'Julian Hyun',
    'jbrunet',
    'Julian Brunet contact',
    'Julian Brunet Mont Garceau',
    'FIS 6100596',
  ],
  alternates: {
    canonical: '/partners',
    languages: {
      en: '/partners',
      fr: '/fr/partenaires',
      'fr-CA': '/fr/partenaires',
      'x-default': '/partners',
    },
  },
  openGraph: {
    url: `${SITE_URL}/partners`,
    locale: 'en_CA',
    alternateLocale: ['fr_CA'],
    title: 'Julian Brunet (Julian Hyun Brunet) — Verified FIS Dossier & Contact',
    description:
      'Direct email contact (coach@jbrunet.com), official socials, LinkedIn, and verified alpine career dossier for Julian Brunet (FIS 6100596).',
    images: [
      {
        url: '/media/og/og-partners.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet (Julian Hyun Brunet) — Partners, Direct Contact & Verified FIS Dossier',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-partners.png'],
  },
};

const PARTNERS_JSONLD = buildPartnersJsonLd('en');

export default function PartnersPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(PARTNERS_JSONLD) }}
      />
      <SiteHeader routeLocale="en" currentPath="/partners" />
      <main id="start-gate" className="course-main">
        <PartnersView routeLocale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}
