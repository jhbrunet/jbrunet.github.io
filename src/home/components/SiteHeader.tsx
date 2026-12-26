import { Suspense } from 'react';
import type { Locale } from '@/home/data/runStore';
import { SiteHeaderClient } from './SiteHeaderClient';
import { SiteHeaderStaticBar } from './siteHeaderShared';

interface SiteHeaderProps {
  routeLocale?: Locale;
  currentPath?: string;
}

export function SiteHeader({ routeLocale, currentPath }: SiteHeaderProps = {}) {
  return (
    <Suspense
      fallback={
        <SiteHeaderStaticBar
          routeLocale={routeLocale ?? 'en'}
          currentPath={currentPath}
        />
      }
    >
      <SiteHeaderClient routeLocale={routeLocale} />
    </Suspense>
  );
}
