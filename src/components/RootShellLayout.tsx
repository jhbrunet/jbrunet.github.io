import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import { SiteLoader } from '@/components/SiteLoader';
import type { Locale } from '@/data/runStore';
import { buildRootGraphJsonLd, SITE_URL } from '@/data/seoData';
import '@/styles/tokens.css';
import '@/styles/base.css';
import '@/styles/layout.css';
import '@/styles/components.css';
import '@/styles/hub.css';
import '@/styles/utilities.css';

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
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

export const ROOT_VIEWPORT: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a0a0a',
};

export const ROOT_METADATA: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Julian Brunet — Alpine Ski Coach & FIS Points Calculator',
    template: '%s — Julian Brunet',
  },
  description:
    'Julian Brunet (Julian Hyun Brunet / jbrunet) — Head Coach U18 FIS Men at Club de Ski Mont Garceau, former #459 world GS racer (34.95, FIS 6100596). Free 2026/27 FIS points calculator & live alpine ski timing.',
  keywords: [
    'Julian Brunet',
    'Julian Hyun Brunet',
    'Julian Hyun',
    'jbrunet',
    'jbrunet ski',
    'FIS 6100596',
    'Club de Ski Mont Garceau',
    'FIS points calculator',
    'FIS ski points',
    'ski points',
    'calculateur points FIS',
    'points FIS ski alpin',
  ],
  authors: [{ name: 'Julian Brunet (Julian Hyun Brunet)', url: SITE_URL }],
  creator: 'Julian Brunet',
  publisher: 'Julian Brunet',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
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
    locale: 'en_CA',
    alternateLocale: ['fr_CA', 'fr_FR'],
    url: `${SITE_URL}/`,
    siteName: 'Julian Brunet',
    title: 'Julian Brunet — Alpine Ski Coach, FIS Racer & Points Calculator',
    description:
      'Julian Brunet (Julian Hyun Brunet / jbrunet): former #459 world GS racer (34.95, FIS 6100596) & Head Coach U18 FIS Men at Mont Garceau. Free 2026/27 FIS points calculator & live timing hub.',
    images: [
      {
        url: '/media/og/og-home.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet (Julian Hyun Brunet) — 34.95 Best GS, #459 World, Head Coach U18 FIS Men',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Julian Brunet — Alpine Ski Coach, FIS Racer & Points Calculator',
    description:
      'Julian Brunet (Julian Hyun Brunet / jbrunet): 34.95 Best GS, #459 World & Head Coach U18 FIS Men. Free 2026/27 FIS points calculator & live alpine timing.',
    images: ['/media/og/og-home.png'],
  },
};

const STRUCTURED_DATA = buildRootGraphJsonLd();

interface RootShellLayoutProps {
  lang: Locale;
  children: React.ReactNode;
}

export function RootShellLayout({ lang, children }: RootShellLayoutProps) {
  const skipLabel =
    lang === 'fr' ? 'Aller au portillon de départ' : 'Skip to Start Gate';

  return (
    <html
      lang={lang}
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
          {skipLabel}
        </a>
        <SiteLoader />
        {children}
      </body>
    </html>
  );
}
