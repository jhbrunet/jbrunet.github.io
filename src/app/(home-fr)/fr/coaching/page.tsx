import type { Metadata } from 'next';
import { CoachingPage } from '@/home/components/coaching/CoachingPage';
import { SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Coaching ski alpin & Stratégie FIS | Julian Brunet',
  },
  description:
    'Coaching privé de ski alpin autour du Mont Garceau, analyse vidéo GS et SL, planification des points FIS 2026/27 avec Julian Brunet (FIS 6100596). Pas encore ouvert : plantez une porte pour choisir ce qui ouvre en premier.',
  keywords: [
    'Julian Brunet coaching',
    'coaching ski alpin privé Québec',
    'stratégie points FIS',
    'coaching Mont Garceau',
    'analyse vidéo ski alpin',
    'Labo Alpin jbrunet',
  ],
  alternates: {
    canonical: '/fr/coaching',
    languages: {
      fr: '/fr/coaching',
      'fr-CA': '/fr/coaching',
      en: '/coaching',
      'x-default': '/coaching',
    },
  },
  openGraph: {
    url: `${SITE_URL}/fr/coaching`,
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    title: 'Coaching ski alpin & Stratégie FIS — Julian Brunet',
    description:
      'Le coaching privé n’est pas encore ouvert. Plantez une porte, gratuitement et anonymement, pour choisir ce qui ouvre en premier : sur neige, sur vidéo ou vos points.',
    images: [
      {
        url: '/media/og/og-coaching-fr.png',
        width: 1200,
        height: 630,
        alt: 'Pas encore ouvert. Coaching de ski privé avec Julian Brunet, Mont Garceau',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-coaching-fr.png'],
  },
};

export default function FrenchCoachingRoute() {
  return <CoachingPage locale="fr" />;
}
