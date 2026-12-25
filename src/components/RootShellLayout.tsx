import type { Metadata, Viewport } from 'next';
import { Barlow_Condensed, IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import { WebVitalsReporter } from '@/components/WebVitalsReporter';
import type { Locale } from '@/data/runStore';
import {
  buildRootGraphJsonLd,
  serializeJsonLd,
  SITE_URL,
} from '@/data/seoData';
import '@/styles/tokens.css';
import '@/styles/base.css';
import '@/styles/layout.css';
import '@/styles/components.css';
import '@/styles/utilities.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-barlow-condensed',
  display: 'swap',
  adjustFontFallback: false,
});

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
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#08090b' },
  ],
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

export const ROOT_METADATA_FR: Metadata = {
  ...ROOT_METADATA,
  title: {
    default: 'Julian Brunet — Entraîneur de ski alpin & Calculateur de points FIS',
    template: '%s — Julian Brunet',
  },
  description:
    'Julian Brunet (Julian Hyun Brunet / jbrunet) — Entraîneur-chef U18 FIS Hommes au Club de Ski Mont Garceau, ancien #459 mondial en GS (34,95, FIS 6100596). Calculateur de points FIS 2026/27 gratuit et chronométrage alpin en direct.',
  openGraph: {
    type: 'website',
    locale: 'fr_CA',
    alternateLocale: ['en_CA'],
    url: `${SITE_URL}/fr`,
    siteName: 'Julian Brunet',
    title: 'Julian Brunet — Entraîneur de ski alpin & Salle Chrono FIS',
    description:
      'Julian Brunet (Julian Hyun Brunet / jbrunet) : ancien #459 mondial en GS (34,95, FIS 6100596) et entraîneur-chef U18 FIS au Mont Garceau. Calculateur de points FIS 2026/27 gratuit et chronométrage en direct.',
    images: [
      {
        url: '/media/og/og-home.png',
        width: 1200,
        height: 630,
        alt: 'Julian Brunet (Julian Hyun Brunet) — Record GS 34,95, #459 mondial, Entraîneur-chef U18 FIS',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Julian Brunet — Entraîneur de ski alpin & Salle Chrono FIS',
    description:
      'Julian Brunet (Julian Hyun Brunet / jbrunet) : record GS 34,95, #459 mondial et entraîneur-chef U18 FIS au Mont Garceau.',
    images: ['/media/og/og-home.png'],
  },
};

const ROOT_JSONLD_EN = serializeJsonLd(buildRootGraphJsonLd('en'));
const ROOT_JSONLD_FR = serializeJsonLd(buildRootGraphJsonLd('fr'));

interface RootShellLayoutProps {
  lang: Locale;
  children: React.ReactNode;
}

const THEME_PREPAINT_SCRIPT =
  "try{if(localStorage.getItem('jb_hub_theme_v1')==='snow'){document.documentElement.dataset.theme='snow';}}catch(e){}";

export function RootShellLayout({ lang, children }: RootShellLayoutProps) {
  const htmlLang = lang === 'fr' ? 'fr-CA' : 'en-CA';
  const skipLabel =
    lang === 'fr' ? 'Aller au contenu principal' : 'Skip to main content';
  const rootJsonLd = lang === 'fr' ? ROOT_JSONLD_FR : ROOT_JSONLD_EN;

  return (
    <html
      lang={htmlLang}
      suppressHydrationWarning
      className={`${barlowCondensed.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_PREPAINT_SCRIPT }} />
        <link
          rel="preload"
          href="/fonts/Libron-Bold.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: rootJsonLd }}
        />
      </head>
      <body>
        <a href="#start-gate" className="skip-link">
          {skipLabel}
        </a>
        {children}
        <WebVitalsReporter />
      </body>
    </html>
  );
}
