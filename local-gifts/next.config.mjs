// Gift links carry a secret token, and the account/checkout/business areas are personal: none of them may be indexed.
// Keep in sync with the disallow list in src/app/robots.js. /business itself is the public Business Sales Page, so `:path+` leaves it indexable.
const NOINDEX_SOURCES = ['/gifts/:path*', '/my-gifts/:path*', '/given/:path*', '/checkout/:path*', '/profile/:path*', '/business/:path+', '/wishlist/:path*', '/favorites/:path*', '/invite/:path*', '/invites/:path*', '/selected/:path*'];
// Selected · Haarlem 30: the personal invitation page and its reply are served by the backend (static files stay in public/selected/static).
const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Local only: parallel builds/tests use their own folder (NEXT_DIST_DIR). Unset on Vercel, so production uses the default .next.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  /* config options here */
  reactCompiler: true,
  async rewrites() {
    return [
      { source: '/selected/:token([A-Za-z0-9_-]{43})', destination: `${API_URL}/selected/:token` },
      // Staff preview behind a signed, 15-minute link (opened from Admin).
      { source: '/selected/preview/:sig([A-Za-z0-9_.-]+)', destination: `${API_URL}/selected/preview/:sig` },
    ];
  },
  async headers() {
    return [
      ...NOINDEX_SOURCES.map((source) => ({
        source,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      })),
      // The Admin preview of a Selected invitation loads these public files (fonts need CORS) from the Admin address.
      { source: '/selected/static/:path*', headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }] },
    ];
  },
};

export default nextConfig;
