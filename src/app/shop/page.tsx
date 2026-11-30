import type { Metadata } from 'next';
import { ShopView } from '@/components/ShopView';
import { TimingRail } from '@/components/TimingRail';

export const metadata: Metadata = {
  title: 'Alpine Lab & Coaching',
  description:
    'Remote FIS video line-geometry review, 2026/27 points strategy consultations, 3D-engineered carbon-composite ski-tech hardware, and field gear from Julian Brunet.',
  alternates: {
    canonical: '/shop',
  },
  openGraph: {
    url: 'https://www.jbrunet.com/shop',
    title: 'Alpine Lab & Coaching — Julian Brunet',
    description:
      'Remote video line-geometry diagnostics, carbon-composite 3D-printed ski tuning tools, and technical field gear engineered at Mont Garceau.',
    images: [
      {
        url: '/media/og/og-shop.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet Alpine Lab — Coaching, 3D Ski Hardware & Field Gear',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-shop.png'],
  },
};

export default function ShopPage() {
  return (
    <div className="course-shell">
      <TimingRail />
      <main id="start-gate" className="course-main">
        <ShopView />
      </main>
    </div>
  );
}
