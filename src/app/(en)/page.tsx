import type { Metadata } from 'next';
import { EditorialDualityBand } from '@/components/EditorialDualityBand';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { StartGateHero } from '@/components/StartGateHero';
import { TheCourse } from '@/components/TheCourse';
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
        <TheCourse routeLocale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}

