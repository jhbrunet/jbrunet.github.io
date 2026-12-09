import { SiteLegalFooter } from '@/components/SiteLegalFooter';
import { StartGateHero } from '@/components/StartGateHero';
import { TheCourse } from '@/components/TheCourse';
import { TimingRail } from '@/components/TimingRail';
import { buildHomeJsonLd } from '@/data/seoData';

const HOME_JSONLD = buildHomeJsonLd();

export default function HomePage() {
  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(HOME_JSONLD) }}
      />
      <TimingRail />
      <main className="course-main">
        <StartGateHero />
        <TheCourse />
        <SiteLegalFooter />
      </main>
    </div>
  );
}

