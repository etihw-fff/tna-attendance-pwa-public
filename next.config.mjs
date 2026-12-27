import os from 'node:os';

const configuredAllowedDevOrigins = (process.env.ALLOWED_DEV_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const localNetworkDevOrigins = Object.values(os.networkInterfaces())
  .flat()
  .filter((entry) => entry?.family === 'IPv4' && !entry.internal)
  .map((entry) => entry.address);

const allowedDevOrigins = Array.from(
  new Set([...configuredAllowedDevOrigins, ...localNetworkDevOrigins]),
);

const robotsHeaders = [
  { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive, noimageindex' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins,
  // This project is built locally on macOS and uploaded to Linux Netlify
  // Functions. Preserve the glibc Argon2id binding in the server trace.
  // The npm argon2 package ships this prebuild on every supported platform.
  outputFileTracingIncludes: {
    '/*': ['./node_modules/argon2/prebuilds/linux-x64/argon2.glibc.node'],
  },
  async headers() {
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      },
      {
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains',
      },
      ...robotsHeaders,
    ];

    const freshDocumentHeaders = [
      {
        key: 'Cache-Control',
        value: 'no-store, max-age=0, must-revalidate',
      },
    ];

    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      // Static PWA launcher paints while the dynamic root HTML starts.
      {
        source: '/',
        headers: freshDocumentHeaders,
      },
      {
        source: '/launch.html',
        headers: freshDocumentHeaders,
      },
      {
        source: '/launch.js',
        headers: freshDocumentHeaders,
      },
      {
        source: '/manifest.webmanifest',
        headers: freshDocumentHeaders,
      },
      {
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
      {
        source: '/admin/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
    ];
  },
};

export default nextConfig;
