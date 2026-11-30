import type { Metadata } from 'next';
import { ShopView } from '@/components/ShopView';
import { TimingRail } from '@/components/TimingRail';

export const metadata: Metadata = {
  title: 'Alpine Lab / Interest Gauge',
  description:
    'Nothing is for sale yet. Anonymous interest voting board for potential private alpine ski coaching, remote video line-geometry review, and future FIS projects from Julian Brunet.',
  alternates: {
    canonical: '/shop',
  },
  openGraph: {
    url: 'https://www.jbrunet.com/shop',
    title: 'Alpine Lab / Interest Gauge — Julian Brunet',
    description:
      'Interested in private alpine coaching or video review? Vote anonymously to gauge demand—zero emails or personal data collected.',
    images: [
      {
        url: '/media/og/og-shop.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet Alpine Lab — Anonymous Coaching Interest Gauge',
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
