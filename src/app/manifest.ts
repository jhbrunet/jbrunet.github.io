import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Julian Brunet — FIS Points Calculator & Live Timing Room',
    short_name: 'JB Timing',
    description:
      'Julian Brunet (FIS 6100596): Free 2026/27 FIS alpine ski points calculator, live FIS timing telemetry, Run 2 target time solver, and Best-3 list simulator.',
    start_url: '/hub',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#0a0a0a',
    theme_color: '#0a0a0a',
    categories: ['sports', 'utilities'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/favicon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
