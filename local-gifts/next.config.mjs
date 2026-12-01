// Gift links carry a secret token, and the account/checkout/business areas are personal: none of them may be indexed.
// Keep in sync with the disallow list in src/app/robots.js. /business itself is the public Business Sales Page, so `:path+` leaves it indexable.
const NOINDEX_SOURCES = ['/gifts/:path*', '/my-gifts/:path*', '/given/:path*', '/checkout/:path*', '/profile/:path*', '/business/:path+', '/wishlist/:path*', '/favorites/:path*', '/invite/:path*', '/invites/:path*'];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Local only: parallel builds/tests use their own folder (NEXT_DIST_DIR). Unset on Vercel, so production uses the default .next.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  /* config options here */
  reactCompiler: true,
  async headers() {
    return NOINDEX_SOURCES.map((source) => ({
      source,
      headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
    }));
  },
};

export default nextConfig;
