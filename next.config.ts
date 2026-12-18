import type { NextConfig } from 'next';

const SECURITY_HEADERS = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=86400; includeSubDomains',
  },
  {
    key: 'Content-Security-Policy-Report-Only',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "worker-src 'self' blob:",
      "child-src 'self' blob:",
      "connect-src 'self' https://va.vercel-scripts.com",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; ') + ';',
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  {
    key: 'X-XSS-Protection',
    value: '0',
  },
];

const API_HEADERS = [
  {
    key: 'X-Robots-Tag',
    value: 'noindex, nofollow, noarchive',
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    globalNotFound: true,
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    qualities: [75, 85, 90],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 480],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: SECURITY_HEADERS,
      },
      {
        source: '/api/:path*',
        headers: API_HEADERS,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/shop',
        destination: '/coaching',
        permanent: true,
      },
      {
        source: '/fr/shop',
        destination: '/fr/coaching',
        permanent: true,
      },
      {
        source: '/confidentialite',
        destination: '/fr/confidentialite',
        permanent: true,
      },
      {
        source: '/conditions',
        destination: '/fr/conditions',
        permanent: true,
      },
      {
        source: '/fr/calculateur-points-fis',
        destination: '/calculateur-points-fis',
        permanent: true,
      },
      {
        source: '/fr/salle-de-chrono',
        destination: '/fr/chrono',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
