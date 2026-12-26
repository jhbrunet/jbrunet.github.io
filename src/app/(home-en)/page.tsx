import type { Metadata } from 'next';
// Before the components: StartGateHero's snow-hero.css has to load after this
import '@/home/styles/home.css';
import { EditorialDualityBand } from '@/home/components/EditorialDualityBand';
import { SiteHeader } from '@/home/components/SiteHeader';
import { SiteLegalFooter } from '@/home/components/SiteLegalFooter';
import { StartGateHero } from '@/home/components/StartGateHero';
import { TheCourse } from '@/home/components/TheCourse';
import { U12ToU18ProgressionSection } from '@/home/components/U12ToU18ProgressionSection';
import { buildHomeJsonLd } from '@/data/seoData';

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
    languages: {
      en: '/',
      fr: '/fr',
      'fr-CA': '/fr',
      'x-default': '/',
    },
  },
};

const HOME_JSONLD = buildHomeJsonLd('en');

export default function HomePage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(HOME_JSONLD) }}
      />
      <SiteHeader routeLocale="en" currentPath="/" />
      <main className="course-main vt-page-main">
        <StartGateHero routeLocale="en" />
        <EditorialDualityBand routeLocale="en" />
        <U12ToU18ProgressionSection routeLocale="en" />
        <TheCourse routeLocale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}

