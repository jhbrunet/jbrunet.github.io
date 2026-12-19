import type { Metadata } from 'next';
import { FisPillarGuideView } from '@/components/FisPillarGuideView';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { buildGuideJsonLd, serializeJsonLd, SITE_URL } from '@/data/seoData';
import { buildClusterAlternates } from '@/lib/routes';
import '@/styles/guide.css';

export const metadata: Metadata = {
  title: {
    absolute: '2026/27 FIS Points Rules & U18 Transition Guide | Julian Brunet',
  },
  description:
    'Complete 2026/27 alpine FIS points guide: Best-3 tech list surcharges (+20%/+44%), Speed Best-2, +8.00 adder applied before category floors (L0–L4), Z = 0.00, first-year U18 Québec/Canada parent guide, and Eastern Canadian venues.',
  keywords: [
    '2026/27 FIS points rules',
    'FIS Best-3 tech rule',
    'FIS +8.00 adder',
    'FIS penalty floors L0 L4',
    'U18 FIS transition Canada',
    'Québec FIS ski venues',
    'Julian Brunet',
  ],
  alternates: buildClusterAlternates('guides', 'en'),
  openGraph: {
    type: 'article',
    locale: 'en_CA',
    alternateLocale: ['fr_CA'],
    url: `${SITE_URL}/guides/fis-points-2026-27`,
    siteName: 'Julian Brunet',
    title: '2026/27 FIS Points Rules & U18 Transition Guide',
    description:
      'Coach-authored 2026/27 FIS points guide covering Best-3 Tech (+20%/+44%), Speed Best-2, +8.00 adder-before-floor, Z = 0.00, U18 parent transition, and Eastern Canadian race venues.',
    images: [
      {
        url: '/media/og/og-hub.png',
        width: 1200,
        height: 630,
        alt: '2026/27 FIS Points Rules & U18 Transition Guide — Julian Brunet',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: '2026/27 FIS Points Rules & U18 Transition Guide',
    description:
      'Best-3 Tech (+20%/+44%), Speed Best-2, +8.00 adder before floors, Z = 0.00, first-year U18 Québec/Canada guide, and Eastern Canadian venues.',
    images: ['/media/og/og-hub.png'],
  },
};

const GUIDE_EN_JSONLD = serializeJsonLd(buildGuideJsonLd('en'));

export default function FisPointsGuideEnPage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: GUIDE_EN_JSONLD }}
      />
      <SiteHeader routeLocale="en" currentPath="/guides/fis-points-2026-27" />
      <main id="start-gate" className="course-main">
        <FisPillarGuideView locale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}
