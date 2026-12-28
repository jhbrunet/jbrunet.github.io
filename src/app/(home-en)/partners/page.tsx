import type { Metadata } from 'next';
import { PartnersPage } from '@/home/components/partners/PartnersPage';
import { SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Partners & Media Kit | Julian Brunet, FIS Alpine Racer & Coach',
  },
  description:
    'Work with Julian Brunet (FIS 6100596), FIS alpine racer and U18 head coach at Mont Garceau, Québec: gear on snow, stories in English and French, and a verified press kit.',
  keywords: [
    'Julian Brunet',
    'Julian Hyun Brunet',
    'Julian Brunet media kit',
    'alpine ski racing partnership Quebec',
    'FIS dossier 6100596',
    'Club de Ski Mont Garceau',
  ],
  alternates: {
    canonical: '/partners',
    languages: {
      en: '/partners',
      fr: '/fr/partenaires',
      'fr-CA': '/fr/partenaires',
      'x-default': '/partners',
    },
  },
  openGraph: {
    url: `${SITE_URL}/partners`,
    locale: 'en_CA',
    alternateLocale: ['fr_CA'],
    title: 'Your name here. Partners & Media Kit — Julian Brunet',
    description:
      'Race gates carry names. Type yours, see it on the cloth, then write to me. Verified FIS record and press kit included.',
    images: [
      {
        url: '/media/og/og-partners.png',
        width: 1200,
        height: 630,
        alt: 'Your name here. A blank race gate, waiting for a partner of Julian Brunet',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-partners.png'],
  },
};

export default function PartnersRoute() {
  return <PartnersPage locale="en" />;
}
