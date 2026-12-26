import type { NextConfig } from 'next';

const SECURITY_HEADERS = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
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
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "media-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self' 'unsafe-inline'",
      "connect-src 'self'",
      'upgrade-insecure-requests',
    ].join('; '),
  },
];

const nextConfig: NextConfig = {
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
          source: '/api/hub/:path*',
          destination: `${hubOrigin}/api/hub/:path*`,
        },
      ];
    }
    return [];
  },
};

export default nextConfig;
