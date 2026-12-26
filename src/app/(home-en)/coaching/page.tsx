import type { Metadata } from 'next';
import { CoachingPage } from '@/home/components/coaching/CoachingPage';
import { SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Alpine Ski Coaching & FIS Strategy | Julian Brunet',
  },
  description:
    'Private alpine ski coaching near Mont Garceau, GS and SL video review, and 2026/27 FIS points planning with Julian Brunet (FIS 6100596). Not open yet: set a gate to choose what opens first.',
  keywords: [
    'Julian Brunet coaching',
    'private alpine ski coaching Quebec',
    'FIS points strategy',
    'Mont Garceau ski coaching',
    'alpine ski video analysis',
    'jbrunet alpine lab',
  ],
  alternates: {
    canonical: '/coaching',
    languages: {
      en: '/coaching',
      fr: '/fr/coaching',
      'fr-CA': '/fr/coaching',
      'x-default': '/coaching',
    },
  },
  openGraph: {
    url: `${SITE_URL}/coaching`,
    locale: 'en_CA',
    alternateLocale: ['fr_CA'],
    title: 'Alpine Ski Coaching & FIS Strategy — Julian Brunet',
    description:
      'Private coaching is not open yet. Set a gate, free and anonymous, to choose what opens first: on snow, on video or on points.',
    images: [
      {
        url: '/media/og/og-coaching.png',
        width: 1200,
        height: 630,
        alt: 'Not open yet. Private ski coaching with Julian Brunet, Mont Garceau',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-coaching.png'],
  },
};

export default function CoachingRoute() {
  return <CoachingPage locale="en" />;
}
