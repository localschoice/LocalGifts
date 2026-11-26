'use client';

/**
 * Shared building blocks for the three brand pages (client pack "LocalGifts_Brand_MASTER_V12", 24 Nov 2026; approved visual direction
 * Mockups/00_Approved_style.png): a photographic hero with a page pill and a restrained red ribbon line, section headings, red pill CTAs
 * and the page wrapper. The white header, logo and navigation are the customer shell's own (TopNav / BottomNav), not repeated here.
 */
import Link from 'next/link';
import Image from 'next/image';
import { MotionConfig, motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export const REVEAL_VIEWPORT = { once: true, margin: '-60px' };
export const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: 'easeOut' } },
};
export const stagger = { hidden: {}, visible: { transition: { staggerChildren: 0.07 } } };

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

export function BrandPage({ page, children }) {
  return (
    <MotionConfig reducedMotion="user">
      <div
        data-testid="brand-page"
        data-page={page}
        className="mx-auto flex w-full max-w-2xl flex-col gap-9 overflow-x-hidden px-4 pb-24 lg:max-w-5xl lg:gap-14 lg:px-8 lg:pt-6"
      >
        {children}
      </div>
    </MotionConfig>
  );
}

/** Red pill CTA. `href` renders a Link, otherwise a button (`onClick`). Every CTA carries `data-brand-cta`; the test id is `brand-cta`
 * except the demo CTA (`brand-demo-cta`). */
export function BrandCta({ href, onClick, children, className, variant = 'solid', testId = 'brand-cta', ...rest }) {
  const cls = cn(
    'inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full px-6 py-3 text-center text-[15px] font-bold leading-tight transition-colors',
    variant === 'solid' ? 'bg-primary text-primary-foreground shadow-[0_6px_16px_-6px_rgba(211,0,20,.6)] hover:bg-primary/90' : 'bg-white text-primary ring-1 ring-primary/30 hover:bg-primary/5',
    FOCUS,
    className,
  );
  const inner = (
    <>
      <span className="text-balance">{children}</span>
      <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
    </>
  );
  if (href) {
    return <Link href={href} className={cls} data-testid={testId} data-brand-cta="" {...rest}>{inner}</Link>;
  }
  return <button type="button" onClick={onClick} className={cls} data-testid={testId} data-brand-cta="" {...rest}>{inner}</button>;
}

/** The thin red ribbon line + white curve the mockup lays along the bottom of each hero. Decorative. */
function HeroRibbon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 400 40" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 -bottom-px h-8 w-full lg:h-12">
      <path d="M0 26 C 90 8, 190 40, 290 22 S 380 14, 400 18 L400 40 L0 40 Z" fill="var(--background)" />
      <path d="M0 26 C 90 8, 190 40, 290 22 S 380 14, 400 18" fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Page hero: the photo as its own banner on top, the pill, the page's one h1, body and a red CTA below it on the photo's dark tone.
 * The supplied hero photos are wide (754 x 328 and 1672 x 941) with the subject spread across the frame, so text laid over a cover
 * crop hid the florist / the phone on phones and the phone on desktop (25 Nov 2026). Stacked, the subject stays in view at every
 * width: phones show a 3:2 crop at `imagePosition`, desktop the full-width 754:328 banner at `imagePositionLg`.
 */
export function BrandHero({ image, imagePosition = 'center', imagePositionLg = 'center', pill, title, body, cta }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
      data-testid="brand-hero"
      className="relative -mx-4 flex flex-col overflow-hidden bg-[#1a0f0a] lg:mx-0 lg:rounded-3xl"
      style={{ '--hero-pos': imagePosition, '--hero-pos-lg': imagePositionLg }}
    >
      <div className="relative aspect-[3/2] w-full sm:aspect-[2/1] lg:aspect-[754/328]" data-testid="brand-hero-image">
        <Image
          src={image}
          alt=""
          fill
          priority
          sizes="(min-width: 1024px) 1024px, 100vw"
          className="object-cover [object-position:var(--hero-pos)] lg:[object-position:var(--hero-pos-lg)]"
        />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#1a0f0a] via-[#1a0f0a]/55 to-transparent lg:h-2/5" />
      </div>
      <div className="relative z-10 -mt-8 px-5 pb-14 lg:-mt-14 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-x-12 lg:px-12 lg:pb-16">
        <div>
          <p className="inline-flex rounded-full bg-white/95 px-3.5 py-1 text-[13px] font-bold text-navy shadow-sm">{pill}</p>
          <h1 className="mt-3 text-balance text-[32px] font-extrabold leading-[1.08] tracking-tight text-white lg:text-5xl">{title}</h1>
          <svg aria-hidden="true" viewBox="0 0 120 10" className="mt-2 h-2.5 w-24 text-primary">
            <path d="M2 7 C 30 1, 80 1, 118 5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
        <div className="lg:pb-3">
          <p className="mt-3 text-[15px] leading-snug text-white/90 lg:mt-0 lg:text-lg">{body}</p>
          {cta && <div className="mt-5">{cta}</div>}
        </div>
      </div>
      <HeroRibbon />
    </motion.section>
  );
}

export function SectionTitle({ children, className, id }) {
  return <h2 id={id} className={cn('text-balance text-[22px] font-extrabold leading-tight text-navy lg:text-3xl', className)}>{children}</h2>;
}

/** A soft blush card with a red round icon, as the mockup's "Herkenbaar?" / "Hoe voelt het" panels. */
export function IconCard({ icon: Icon, children, className }) {
  return (
    <div className={cn('flex items-start gap-4 rounded-3xl bg-[#FDF0EF] p-5 ring-1 ring-primary/10 lg:p-7', className)}>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-primary ring-1 ring-primary/20">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export const cardFocus = FOCUS;
