import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import { SiteLoader } from '@/components/SiteLoader';
import '@/styles/tokens.css';
import '@/styles/base.css';
import '@/styles/layout.css';
import '@/styles/components.css';
import '@/styles/hub.css';
import '@/styles/utilities.css';

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-sans',
  display: 'swap',
  adjustFontFallback: false,
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-mono',
  display: 'swap',
  adjustFontFallback: false,
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a0a0a',
};

export const metadata: Metadata = {
  metadataBase: new URL('https://www.jbrunet.com'),
  title: {
    default: 'Julian Brunet / FIS 6100596 / Head Coach U18 FIS Men',
    template: '%s — Julian Brunet',
  },
  description:
    'Julian Brunet: Alpine GS specialist (Best GS 34.95, #459 World FIS peak) turned Head Coach, U18 FIS Men at Club de Ski Mont Garceau. Live FIS timing telemetry and Alpine Lab.',
  alternates: {
    canonical: '/',
  },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    url: 'https://www.jbrunet.com/',
    siteName: 'Julian Brunet',
    title: 'Julian Brunet / The Run (FIS 6100596)',
    description:
      'Alpine GS specialist (Best GS 34.95, #459 World) & Head Coach U18 FIS Men at Club de Ski Mont Garceau. Live FIS timing engine & Alpine Lab.',
    images: [
      {
        url: '/media/og/og-home.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet — 34.95 Best GS, #459 World, Head Coach U18 FIS Men',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Julian Brunet / FIS 6100596 / Head Coach U18 FIS Men',
    description:
      'Alpine GS specialist (Best GS 34.95, #459 World) & Head Coach U18 FIS Men. Live FIS timing telemetry and Alpine Lab.',
    images: ['/media/og/og-home.png'],
  },
};

const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Person',
      '@id': 'https://www.jbrunet.com/#person',
      name: 'Julian Brunet',
      url: 'https://www.jbrunet.com/',
      jobTitle: 'Head Coach, U18 FIS Men',
      affiliation: {
        '@type': 'SportsOrganization',
        name: 'Club de Ski Mont Garceau',
      },
      nationality: 'Canada',
      identifier: 'FIS 6100596',
      email: 'mailto:coach@jbrunet.com',
      sameAs: [
        'https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=AL&competitorid=256564',
        'https://www.instagram.com/julian.hyun.brunet/',
        'https://www.instagram.com/kingjulianhq/',
        'https://www.tiktok.com/@kingjulianhq',
      ],
    },
    {
      '@type': 'WebApplication',
      '@id': 'https://www.jbrunet.com/hub#app',
      name: 'Julian Brunet FIS Timing Room',
      url: 'https://www.jbrunet.com/hub',
      applicationCategory: 'SportsApplication',
      operatingSystem: 'Any',
      description:
        'Live FIS alpine ski racing timing telemetry, 2026/27 penalty calculator, inverse target time calculator, next-list simulator, and athlete lookup.',
      author: { '@id': 'https://www.jbrunet.com/#person' },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <head>
        <link
          rel="preload"
          href="/fonts/Libron-Bold.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/Libron-Italic.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
      </head>
      <body>
        <a href="#start-gate" className="skip-link">
          Skip to Start Gate
        </a>
        <SiteLoader />
        {children}
      </body>
    </html>
  );
}
