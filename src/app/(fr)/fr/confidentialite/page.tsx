import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/LegalDocumentView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildLegalJsonLd } from '@/data/legalData';
import { serializeJsonLd, SITE_URL } from '@/data/seoData';
import { buildClusterAlternates } from '@/lib/routes';

export const metadata: Metadata = {
  title: {
    absolute: 'Politique de confidentialité (Loi 25) | Julian Brunet',
  },
  description:
    'Politique de confidentialité et avis Loi 25 (Québec) / LPRPDE pour jbrunet.com : Responsable de la protection des renseignements personnels (Julian Brunet), portabilité (art. 27), désindexation (art. 28.1), analyse locale sur l’appareil et sous-traitants hors Québec.',
  alternates: buildClusterAlternates('privacy', 'fr'),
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

const PRIVACY_FR_JSONLD = serializeJsonLd(buildLegalJsonLd('privacy', 'fr'));

export default function ConfidentialitePage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: PRIVACY_FR_JSONLD,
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
