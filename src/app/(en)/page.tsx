import type { Metadata } from 'next';
import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { StartGateHero } from '@/components/StartGateHero';
import { TheCourse } from '@/components/TheCourse';
import { TimingRail } from '@/components/TimingRail';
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
      <link
        rel="preload"
        as="image"
        href="/media/hero/hero-portrait.avif"
        type="image/avif"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(HOME_JSONLD) }}
      />
      <TimingRail routeLocale="en" />
      <main className="course-main">
        <StartGateHero routeLocale="en" />
        <TheCourse routeLocale="en" />
        <SiteLegalFooter routeLocale="en" />
      </main>
    </div>
  );
}

