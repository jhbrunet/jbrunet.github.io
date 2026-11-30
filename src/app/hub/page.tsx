import { Suspense } from 'react';
import type { Metadata } from 'next';
import { TimingRail } from '@/components/TimingRail';
import { HubShell } from '@/components/hub/HubShell';

export const metadata: Metadata = {
  title: 'Timing Room / FIS Hub',
  description:
    'Mobile-first FIS alpine ski racing hub: live timing telemetry, 2026/27 penalty calculator, instant target time slider, next-list simulator, and athlete lookup.',
  alternates: {
    canonical: '/hub',
  },
  openGraph: {
    url: 'https://www.jbrunet.com/hub',
    title: 'Timing Room / FIS Hub — Julian Brunet',
    description:
      'Live FIS alpine timing telemetry, 2026/27 penalty engine, target time calculator, and athlete head-to-head lookup.',
    images: [
      {
        url: '/media/og/og-hub.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet FIS Timing Room — Race-Day Telemetry',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-hub.png'],
  },
};

export default function HubPage() {
  return (
    <div className="course-shell">
      <TimingRail />
      <main id="start-gate" className="course-main hub-main">
        <Suspense fallback={<div className="hub-container" />}>
          <HubShell />
        </Suspense>
      </main>
    </div>
  );
}
