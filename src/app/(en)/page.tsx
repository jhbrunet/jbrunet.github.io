import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { StartGateHero } from '@/components/StartGateHero';
import { TheCourse } from '@/components/TheCourse';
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
      <main className="course-main">
        <StartGateHero routeLocale="en" />
        <TheCourse routeLocale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}

