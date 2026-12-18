import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/LegalDocumentView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildLegalJsonLd } from '@/data/legalData';
import { SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Politique de confidentialité (Loi 25) | Julian Brunet',
  },
  description:
    'Politique de confidentialité et avis Loi 25 (Québec) / LPRPDE pour jbrunet.com : Responsable de la protection des renseignements personnels (Julian Brunet), portabilité (art. 27), désindexation (art. 28.1), analyse locale sur l’appareil et sous-traitants hors Québec.',
  alternates: {
    canonical: '/fr/confidentialite',
    languages: {
      fr: '/fr/confidentialite',
      'fr-CA': '/fr/confidentialite',
      en: '/privacy',
      'en-CA': '/privacy',
      'x-default': '/privacy',
    },
  },
  openGraph: {
    type: 'website',
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    url: `${SITE_URL}/fr/confidentialite`,
    siteName: 'Julian Brunet',
    title: 'Politique de confidentialité (Loi 25) — Julian Brunet',
    description:
      'Politique de confidentialité à collecte minimale, droits Loi 25 (art. 27, 28.1, 32) et coordonnées du Responsable RPRP pour jbrunet.com.',
  },
};

const PRIVACY_FR_JSONLD = buildLegalJsonLd('privacy', 'fr');

export default function ConfidentialitePage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(PRIVACY_FR_JSONLD).replace(/</g, '\\u003c'),
        }}
      />
      <SiteHeader routeLocale="fr" currentPath="/fr/confidentialite" />
      <main id="start-gate" className="course-main">
        <LegalDocumentView kind="privacy" locale="fr" />
        <SiteLegalFooter routeLocale="fr" />
      </main>
    </div>
  );
}
