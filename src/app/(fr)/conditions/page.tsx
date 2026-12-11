import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/LegalDocumentView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildLegalJsonLd } from '@/data/legalData';
import { SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Conditions d’utilisation & Non-affiliation FIS | Julian Brunet',
  },
  description:
    'Conditions d’utilisation, avis de non-affiliation à la FIS et avertissement sur les estimations provisoires de points de ski alpin sur jbrunet.com.',
  alternates: {
    canonical: '/conditions',
    languages: {
      fr: '/conditions',
      'fr-CA': '/conditions',
      en: '/terms',
      'x-default': '/terms',
    },
  },
  openGraph: {
    type: 'website',
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    url: `${SITE_URL}/conditions`,
    siteName: 'Julian Brunet',
    title: 'Conditions d’utilisation & Non-affiliation FIS — Julian Brunet',
    description:
      'Avis de non-affiliation à la FIS, estimations provisoires et conditions d’utilisation de jbrunet.com.',
  },
};

const TERMS_FR_JSONLD = buildLegalJsonLd('terms', 'fr');

export default function ConditionsPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(TERMS_FR_JSONLD) }}
      />
      <SiteHeader routeLocale="fr" currentPath="/conditions" />
      <main id="start-gate" className="course-main">
        <LegalDocumentView kind="terms" locale="fr" />
        <SiteLegalFooter routeLocale="fr" />
      </main>
    </div>
  );
}
