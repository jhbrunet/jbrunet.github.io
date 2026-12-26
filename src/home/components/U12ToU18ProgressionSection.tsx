import type { Locale } from '@/home/data/runStore';
import { U12ToU18ProgressionStage } from './U12ToU18ProgressionStage';

interface U12ToU18ProgressionSectionProps {
  routeLocale?: Locale;
}

export function U12ToU18ProgressionSection({
  routeLocale = 'en',
}: U12ToU18ProgressionSectionProps) {
  return <U12ToU18ProgressionStage routeLocale={routeLocale} />;
}
