import type { NextConfig } from 'next';

const GLOBAL_CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob: https://*.r2.cloudflarestorage.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.r2.cloudflarestorage.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const DIAGRAMS_CSP_REPORT_ONLY = GLOBAL_CSP_REPORT_ONLY.replace(
  "frame-ancestors 'none'",
  "frame-ancestors 'self'"
);

const PRIVATE_NO_STORE_HEADERS = [
  { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
  { key: 'Pragma', value: 'no-cache' },
];

const GUARDIAN_NO_STORE_HEADERS = [
  { key: 'Cache-Control', value: 'no-store, max-age=0' },
  { key: 'Pragma', value: 'no-cache' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    '/diagrams/*': ['./protected_media/diagrams/**/*'],
    '/diagrams/**': ['./protected_media/diagrams/**/*'],
    '/book/*': ['./protected_media/book/**/*'],
    '/book/**': ['./protected_media/book/**/*'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains',
          },
          {
            key: 'Content-Security-Policy-Report-Only',
            value: GLOBAL_CSP_REPORT_ONLY,
          },
        ],
      },
      {
        source: '/diagrams/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
          {
            key: 'Content-Security-Policy-Report-Only',
            value: DIAGRAMS_CSP_REPORT_ONLY,
          },
          ...PRIVATE_NO_STORE_HEADERS,
        ],
      },
      {
        source: '/book/:path*',
        headers: PRIVATE_NO_STORE_HEADERS,
      },
      {
        source: '/api/:path*',
        headers: PRIVATE_NO_STORE_HEADERS,
      },
      {
        source: '/app/:path*',
        headers: PRIVATE_NO_STORE_HEADERS,
      },
      {
        source: '/admin/:path*',
        headers: PRIVATE_NO_STORE_HEADERS,
      },
      {
        source: '/onboarding/:path*',
        headers: PRIVATE_NO_STORE_HEADERS,
      },
      {
        source: '/guardian/:path*',
        headers: GUARDIAN_NO_STORE_HEADERS,
      },
      {
        source: '/api/guardian/:path*',
        headers: GUARDIAN_NO_STORE_HEADERS,
      },
    ];
  },
};

export default nextConfig;
