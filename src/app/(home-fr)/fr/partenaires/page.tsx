import type { Metadata } from 'next';
import { PartnersPage } from '@/home/components/partners/PartnersPage';
import { SITE_URL } from '@/data/seoData';

export const metadata: Metadata = {
  title: {
    absolute: 'Partenaires et dossier de presse | Julian Brunet, ski alpin FIS',
  },
  description:
    'Travailler avec Julian Brunet (FIS 6100596), coureur FIS et entraîneur-chef U18 au Mont Garceau : matériel sur la neige, contenu en français et en anglais, dossier de presse vérifié.',
  keywords: [
    'Julian Brunet',
    'Julian Hyun Brunet',
    'dossier de presse Julian Brunet',
    'dossier FIS 6100596',
    'Club de Ski Mont Garceau',
    'partenaires ski alpin Québec',
  ],
  alternates: {
    canonical: '/fr/partenaires',
    languages: {
      fr: '/fr/partenaires',
      'fr-CA': '/fr/partenaires',
      en: '/partners',
      'x-default': '/partners',
    },
  },
  openGraph: {
    url: `${SITE_URL}/fr/partenaires`,
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    title: 'Votre nom ici. Partenaires et dossier de presse — Julian Brunet',
    description:
      'Les portes de course affichent des noms. Écrivez le vôtre, voyez-le sur le panneau, puis écrivez-moi. Bilan FIS vérifié et dossier de presse inclus.',
    images: [
      {
        url: '/media/og/og-partners-fr.png',
        width: 1200,
        height: 630,
        alt: 'Votre nom ici. Une porte de course au panneau vierge, en attente d’un partenaire de Julian Brunet',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/media/og/og-partners-fr.png'],
  },
};

export default function FrenchPartnersRoute() {
  return <PartnersPage locale="fr" />;
}
