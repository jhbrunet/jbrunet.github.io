import type { Metadata } from 'next';
// Before the components: StartGateHero's snow-hero.css has to load after this
import '@/styles/home.css';
import { EditorialDualityBand } from '@/components/EditorialDualityBand';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { StartGateHero } from '@/components/StartGateHero';
import { TheCourse } from '@/components/TheCourse';
import { U12ToU18ProgressionSection } from '@/components/U12ToU18ProgressionSection';
import { buildHomeJsonLd, serializeJsonLd } from '@/data/seoData';
import { buildClusterAlternates } from '@/lib/routes';

export const metadata: Metadata = {
  alternates: buildClusterAlternates('home', 'en'),
};

const HOME_JSONLD = serializeJsonLd(buildHomeJsonLd('en'));

export default function HomePage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: HOME_JSONLD }}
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

