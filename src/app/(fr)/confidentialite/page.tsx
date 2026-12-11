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
    'Politique de confidentialité et avis Loi 25 (Québec) / LPRPDE pour jbrunet.com : Responsable de la protection des renseignements personnels (Julian Brunet), architecture sans formulaire, stockage local et hébergement hors Québec.',
  alternates: {
    canonical: '/confidentialite',
    languages: {
      fr: '/confidentialite',
      'fr-CA': '/confidentialite',
      en: '/privacy',
      'x-default': '/privacy',
    },
  },
  openGraph: {
    type: 'website',
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    url: `${SITE_URL}/confidentialite`,
    siteName: 'Julian Brunet',
    title: 'Politique de confidentialité (Loi 25) — Julian Brunet',
    description:
      'Politique de confidentialité à collecte minimale et coordonnées du Responsable Loi 25 pour jbrunet.com.',
  },
};

const PRIVACY_FR_JSONLD = buildLegalJsonLd('privacy', 'fr');

export default function ConfidentialitePage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(PRIVACY_FR_JSONLD) }}
      />
      <SiteHeader routeLocale="fr" currentPath="/confidentialite" />
      <main id="start-gate" className="course-main">
        <LegalDocumentView kind="privacy" locale="fr" />
        <SiteLegalFooter routeLocale="fr" />
      </main>
    </div>
  );
}
