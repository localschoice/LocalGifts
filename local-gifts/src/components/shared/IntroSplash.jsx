'use client';

/**
 * Review #32 - the intro: the approved LocalGifts logo with the tagline (client SVG of 13 Nov 2026, used as supplied on white) shown full screen while
 * the app opens at "/" (before it decides between Home, Discover and the business dashboard). It is transparent
 * artwork on a plain background - not a picture rectangle - in a fixed-aspect box, so it never shifts or crops and stays
 * sharp. The behavior (once per session, ~1.3s, then redirect) lives in app/(customer)/page.js and is unchanged.
 */
import Image from 'next/image';
import { motion } from 'motion/react';

export function IntroSplash() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      data-testid="intro-splash"
      className="fixed inset-0 z-50 flex items-center justify-center bg-white"
    >
      <div className="relative aspect-[1505/590] w-[72vw] max-w-[560px]">
        <Image src="/brand/localgifts-logo-slogan.svg" alt="LocalGifts - De mooiste cadeaus, van dichtbij." fill priority unoptimized sizes="(min-width: 778px) 560px, 72vw" className="object-contain" />
      </div>
    </motion.div>
  );
}
