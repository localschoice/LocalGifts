'use client';

/**
 * Review #32 - the intro: the approved LocalGifts logo with the tagline (client SVG of 13 Nov 2026, used as supplied on white) shown full screen while
 * the app opens at "/" (before it decides between Home, Discover and the business dashboard). It is transparent
 * artwork on a plain background - not a picture rectangle - in a fixed-aspect box, so it never shifts or crops and stays
 * sharp. The behavior (once per session, ~1.3s, then redirect) lives in app/(customer)/page.js and is unchanged.
 */
import { BrandLogo } from './BrandLogo';
import { LOGO_WIDTH } from '@/lib/brandAssets';
import { motion } from 'motion/react';

export function IntroSplash() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      data-testid="intro-splash"
      role="status"
      aria-busy="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background px-6"
    >
      {/* 27 Nov 2026 brief: full-screen loading screens show the slogan logo at 240 px (24 px clear on each side on narrow phones). */}
      <BrandLogo art="slogan" width={`min(${LOGO_WIDTH.loading}px, calc(100vw - 48px))`} testId="loading-logo" />
    </motion.div>
  );
}
