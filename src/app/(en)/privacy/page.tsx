import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/LegalDocumentView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildLegalJsonLd } from '@/data/legalData';
import { serializeJsonLd, SITE_URL } from '@/data/seoData';
import { buildClusterAlternates } from '@/lib/routes';

export const metadata: Metadata = {
  title: {
    absolute: 'Privacy Policy (Québec Law 25) | Julian Brunet',
  },
  description:
    'Privacy Policy and Québec Law 25 / PIPEDA disclosures for jbrunet.com: Privacy Officer contact (Julian Brunet), zero-form architecture, local storage inventory, and cross-border hosting safeguards.',
  alternates: buildClusterAlternates('privacy', 'en'),
  openGraph: {
    type: 'website',
    locale: 'en_CA',
    alternateLocale: ['fr_CA'],
    url: `${SITE_URL}/privacy`,
    siteName: 'Julian Brunet',
    title: 'Privacy Policy (Québec Law 25) — Julian Brunet',
    description:
      'Minimal-data, zero-form Privacy Policy and Québec Law 25 Privacy Officer disclosure for jbrunet.com.',
  },
};

const PRIVACY_EN_JSONLD = serializeJsonLd(buildLegalJsonLd('privacy', 'en'));

export default function PrivacyPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: PRIVACY_EN_JSONLD,
        }}
      />
      <SiteHeader routeLocale="en" currentPath="/privacy" />
      <main id="start-gate" className="course-main">
        <LegalDocumentView kind="privacy" locale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}
