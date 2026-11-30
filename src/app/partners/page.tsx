import type { Metadata } from 'next';
import { PartnersView } from '@/components/PartnersView';
import { TimingRail } from '@/components/TimingRail';

export const metadata: Metadata = {
  title: 'Finish Area / Partners & Contact',
  description:
    'Direct email contact (coach@jbrunet.com), official Instagram & TikTok socials, printable 1-page dossier, and verified alpine career record for Julian Brunet (FIS 6100596).',
  alternates: {
    canonical: '/partners',
  },
  openGraph: {
    url: 'https://www.jbrunet.com/partners',
    title: 'Finish Area / Partners & Contact — Julian Brunet',
    description:
      'Direct email contact (coach@jbrunet.com), official socials, and verified alpine career dossier for Julian Brunet (FIS 6100596).',
    images: [
      {
        url: '/media/og/og-partners.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet — Partners, Direct Contact & Verified FIS Dossier',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-partners.png'],
  },
};

export default function PartnersPage() {
  return (
    <div className="course-shell">
      <TimingRail />
      <main id="start-gate" className="course-main">
        <PartnersView />
      </main>
    </div>
  );
}
