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
  images: {
    formats: ['image/avif', 'image/webp'],
    qualities: [75, 85, 90],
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
    ];
  },
  async rewrites() {
    if (process.env.NODE_ENV === 'development' || !process.env.VERCEL) {
      const hubOrigin = process.env.HUB_API_ORIGIN ?? 'http://127.0.0.1:8000';
      return [
        {
          source: '/api/hub/:head((?!interest(?:/|$))[^/]+)/:rest*',
          destination: `${hubOrigin}/api/hub/:head/:rest*`,
        },
      ];
    }
    return [];
  },
};

export default nextConfig;
