import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Julian Brunet — Alpine Portfolio & FIS Timing Room',
    short_name: 'JB Timing',
    description:
      'Alpine GS specialist (Best GS 34.95, #459 World) & Head Coach U18 FIS Men. Live FIS timing telemetry, 2026/27 penalty engine, and Alpine Lab.',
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
