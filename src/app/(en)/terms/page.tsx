import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/LegalDocumentView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildLegalJsonLd } from '@/data/legalData';
import { serializeJsonLd, SITE_URL } from '@/data/seoData';
import { buildClusterAlternates } from '@/lib/routes';

export const metadata: Metadata = {
  title: {
    absolute: 'Terms of Use & FIS Non-Affiliation | Julian Brunet',
  },
  description:
    'Terms of Use, FIS non-affiliation notice, and provisional alpine ski points calculation disclaimer for jbrunet.com.',
  alternates: buildClusterAlternates('terms', 'en'),
  openGraph: {
    type: 'website',
    locale: 'en_CA',
    alternateLocale: ['fr_CA'],
    url: `${SITE_URL}/terms`,
    siteName: 'Julian Brunet',
    title: 'Terms of Use & FIS Non-Affiliation — Julian Brunet',
    description:
      'Independent alpine ski-racing tools disclaimer, FIS non-affiliation notice, and Terms of Use for jbrunet.com.',
  },
};

const TERMS_EN_JSONLD = serializeJsonLd(buildLegalJsonLd('terms', 'en'));

export default function TermsPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: TERMS_EN_JSONLD,
        }}
      />
      <SiteHeader routeLocale="en" currentPath="/terms" />
      <main id="start-gate" className="course-main">
        <LegalDocumentView kind="terms" locale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}
