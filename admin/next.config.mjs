/** @type {import('next').NextConfig} */
const nextConfig = {
  // Local only: parallel builds/tests use their own folder (NEXT_DIST_DIR). Unset on Vercel, so production uses the default .next.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  /* config options here */
  reactCompiler: true,
};

export default nextConfig;
