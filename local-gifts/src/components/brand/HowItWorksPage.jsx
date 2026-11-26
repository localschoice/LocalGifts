'use client';

/**
 * "Hoe LocalGifts werkt" / "How LocalGifts works" (client pack LocalGifts_How_It_Works_MASTER_V4, 26 Nov 2026). The dedicated consumer
 * page every homepage how-it-works card and CTA opens: café hero, three equal step cards, the Gift Reveal strip, four benefits and a
 * closing skyline. Built from the V12 brand-page parts (BrandPage, BrandCta, SectionTitle) inside the customer shell, so the white
 * header, logo and navigation are the app's own. Navigation per the pack: Ontdek Gifts -> Discover, Help mij kiezen -> Give,
 * Bekijk de Gift Reveal -> the existing example video. No purchase, pricing or redemption logic here.
 */
import { useState } from 'react';
import Image from 'next/image';
import { motion, useReducedMotion } from 'motion/react';
import { CreditCard, Gift, Heart, Play, Search, Store, Users } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { ExampleVideo, EXAMPLE_VIDEO_SRC } from '@/components/checkout/PurchaseOptionsPopup';
import { BrandCta, BrandPage, REVEAL_VIEWPORT, SectionTitle, fadeUp, stagger } from './BrandUI';

const STEPS = [
  { key: 'discover', n: '01', icon: Search, image: '/home/how-discover.jpg', position: 'center 40%' },
  { key: 'choose', n: '02', icon: Gift, image: '/home/how-choose.jpg', position: 'center 35%' },
  { key: 'enjoy', n: '03', icon: Heart, image: '/how-it-works/enjoy.jpg', position: 'center' },
];

// Choice and Surprise keep the app's own type icons (CreditCard / Gift, as on the Gift page badge).
const BENEFITS = [
  { key: 'choice', icon: CreditCard },
  { key: 'surprise', icon: Gift },
  { key: 'who', icon: Users },
  { key: 'use', icon: Store },
];

/** The red ribbon wave under the hero (decorative). */
function Wave() {
  return (
    <svg aria-hidden="true" viewBox="0 0 400 40" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 -bottom-px h-8 w-full lg:h-12">
      <path d="M0 22 C 110 40, 230 6, 400 24 L400 40 L0 40 Z" fill="var(--background)" />
      <path d="M0 22 C 110 40, 230 6, 400 24" fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Soft blush Haarlem-style skyline (church tower, gables, windmill) behind the closing CTA. Decorative, drawn in code. */
function Skyline() {
  return (
    <svg aria-hidden="true" viewBox="0 0 800 120" preserveAspectRatio="xMidYMax slice" className="pointer-events-none absolute inset-x-0 bottom-0 h-28 w-full text-primary/[0.09] lg:h-36" data-testid="hiw-skyline">
      <g fill="currentColor">
        <path d="M0 120 V92 h22 v-10 l10 -10 l10 10 v10 h16 v-18 l12 -12 l12 12 v18 h14 V120 Z" />
        <path d="M100 120 V60 h8 V40 l6 -22 l6 22 v20 h8 V120 Z" />
        <path d="M128 120 V88 h20 v-12 l10 -10 l10 10 v12 h14 v-20 l9 -9 l9 9 v20 h12 V120 Z" />
        <path d="M240 120 V96 h26 v-8 l13 -12 l13 12 v8 h20 V120 Z" />
        <path d="M560 120 V90 h18 v-14 l11 -11 l11 11 v14 h16 v-8 l9 -9 l9 9 v8 h20 V120 Z" />
        <path d="M660 120 V98 h24 V120 Z" />
        <g transform="translate(720 52)">
          <path d="M-9 68 L-5 18 h10 L9 68 Z" />
          <circle cx="0" cy="16" r="4" />
          <path d="M0 16 L-30 -10 l4 -4 L0 12 Z M0 16 L26 -14 l4 4 L4 16 Z M0 16 L28 42 l-4 4 L-2 20 Z M0 16 L-28 44 l-4 -4 L-2 14 Z" />
        </g>
        <path d="M760 120 V100 h40 V120 Z" />
      </g>
    </svg>
  );
}

function Hero({ t }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
      data-testid="hiw-hero"
      className="relative -mx-4 overflow-hidden bg-[#FFF4F3] lg:mx-0 lg:grid lg:min-h-[440px] lg:grid-cols-2 lg:rounded-3xl"
    >
      <div className="relative aspect-[4/3] w-full sm:aspect-[2/1] lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto lg:w-[58%]" data-testid="hiw-hero-image">
        <Image src="/how-it-works/hero.jpg" alt="" fill priority sizes="(min-width: 1024px) 600px, 100vw" className="object-cover object-[60%_center]" />
        {/* blush fade into the text column, as in the mockup */}
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#FFF4F3] to-transparent lg:inset-y-0 lg:-left-px lg:right-auto lg:h-full lg:w-3/5 lg:bg-gradient-to-r lg:via-[#FFF4F3]/60" />
      </div>
      <div className="relative z-10 -mt-6 px-5 pb-14 lg:col-start-1 lg:mt-0 lg:flex lg:flex-col lg:justify-center lg:py-14 lg:pl-12 lg:pr-4">
        <p className="inline-flex w-fit rounded-full bg-white px-3.5 py-1 text-[13px] font-bold text-primary shadow-sm">{t('hiw.hero.pill', 'How LocalGifts works')}</p>
        <h1 className="mt-3 text-balance text-[34px] font-extrabold leading-[1.05] tracking-tight text-navy lg:text-5xl" data-testid="hiw-title">{t('hiw.hero.title', 'Discover. Choose. Enjoy.')}</h1>
        <svg aria-hidden="true" viewBox="0 0 120 10" className="mt-2 h-2.5 w-28 text-primary">
          <path d="M2 7 C 30 1, 80 1, 118 5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <p className="mt-3 text-balance text-xl font-extrabold leading-snug text-navy lg:text-2xl">{t('hiw.hero.subtitle', 'Special gifts from local businesses.')}</p>
        <p className="mt-2 max-w-md text-[15px] leading-snug text-navy/80 lg:text-base">{t('hiw.hero.body', '')}</p>
        <div className="mt-5"><BrandCta href="/discover" testId="hiw-hero-cta">{t('hiw.hero.cta', 'Explore Gifts')}</BrandCta></div>
      </div>
      <Wave />
    </motion.section>
  );
}

function RevealStrip({ t, onWatch }) {
  const reduced = useReducedMotion();
  return (
    <motion.section variants={fadeUp} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} data-testid="hiw-reveal"
      className="flex flex-col items-center gap-5 overflow-hidden rounded-3xl bg-[#FDF0EF] p-5 ring-1 ring-primary/10 sm:flex-row sm:gap-8 sm:p-7 lg:px-12">
      <button type="button" onClick={onWatch} aria-label={t('hiw.reveal.cta', 'Watch the Gift Reveal')}
        className="relative h-56 w-32 shrink-0 overflow-hidden rounded-[22px] bg-black ring-4 ring-navy shadow-lg focus-visible:outline-none focus-visible:ring-primary sm:h-60 sm:w-[136px]" data-testid="hiw-reveal-phone">
        {/* The production example Reveal video (muted preview), not an illustrated phone screen. */}
        <video src={`${EXAMPLE_VIDEO_SRC}#t=2`} muted playsInline loop autoPlay={!reduced} preload="metadata" className="absolute inset-0 size-full object-cover" aria-hidden="true" tabIndex={-1} />
        <span className="absolute inset-0 flex items-center justify-center bg-black/10">
          <span className="flex size-11 items-center justify-center rounded-full bg-white/90 text-primary shadow"><Play className="size-5 translate-x-px fill-current" aria-hidden="true" /></span>
        </span>
      </button>
      <div className="min-w-0 flex-1 text-center sm:text-left">
        <SectionTitle>{t('hiw.reveal.title', 'The LocalGifts Gift Reveal')}</SectionTitle>
        <p className="mt-2 text-[15px] leading-snug text-navy/80 lg:text-base">{t('hiw.reveal.body', '')}</p>
        <div className="mt-4">
          <BrandCta onClick={onWatch} variant="outline" testId="hiw-reveal-cta">{t('hiw.reveal.cta', 'Watch the Gift Reveal')}</BrandCta>
        </div>
      </div>
    </motion.section>
  );
}

export function HowItWorksPage() {
  const { t } = useLocalization();
  const [video, setVideo] = useState(false);
  return (
    <BrandPage page="how-it-works">
      <Hero t={t} />

      <motion.section variants={stagger} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="grid gap-4 lg:grid-cols-3 lg:gap-6" aria-labelledby="hiw-steps" data-testid="hiw-steps">
        <h2 id="hiw-steps" className="sr-only">{t('hiw.hero.title', 'Discover. Choose. Enjoy.')}</h2>
        {STEPS.map(({ key, n, icon: Icon, image, position }) => (
          <motion.article key={key} variants={fadeUp} data-testid="hiw-step" data-step={key} className="flex flex-col overflow-hidden rounded-3xl bg-[#FDF6F5] ring-1 ring-black/5 shadow-[0_8px_24px_-16px_rgba(30,20,60,.35)]">
            <div className="relative aspect-[3/2] w-full">
              <Image src={image} alt="" fill sizes="(min-width: 1024px) 33vw, 100vw" className="object-cover" style={{ objectPosition: position }} />
            </div>
            <div className="relative px-5 pb-6 pt-7">
              <span className="absolute -top-6 left-4 flex size-12 items-center justify-center rounded-full bg-[#FDF6F5] text-lg font-extrabold text-primary" data-testid="hiw-step-number">{n}</span>
              <h3 className="flex items-center gap-2 text-[22px] font-extrabold leading-tight text-navy">
                <Icon className="size-6 shrink-0 text-primary" strokeWidth={2.2} aria-hidden="true" />
                {t(`hiw.step.${key}.title`, '')}
              </h3>
              <p className="mt-2 text-[15px] leading-snug text-navy/80">{t(`hiw.step.${key}.body`, '')}</p>
            </div>
          </motion.article>
        ))}
      </motion.section>

      <RevealStrip t={t} onWatch={() => setVideo(true)} />

      <motion.section variants={stagger} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-navy/10" data-testid="hiw-benefits">
        {BENEFITS.map(({ key, icon: Icon }) => (
          <motion.div key={key} variants={fadeUp} className="flex min-w-0 flex-col gap-2 lg:flex-row lg:gap-3 lg:px-5" data-testid="hiw-benefit" data-benefit={key}>
            <Icon className="size-8 shrink-0 text-primary" strokeWidth={1.8} aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="text-base font-extrabold leading-tight text-navy">{t(`hiw.benefit.${key}.title`, '')}</h3>
              <p className="mt-1 text-[13.5px] leading-snug text-navy/75">{t(`hiw.benefit.${key}.body`, '')}</p>
            </div>
          </motion.div>
        ))}
      </motion.section>

      <motion.section variants={fadeUp} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} data-testid="hiw-closing"
        className="relative -mx-4 overflow-hidden bg-gradient-to-b from-background to-[#FDECEA] px-5 pb-28 pt-8 text-center lg:mx-0 lg:rounded-3xl lg:pb-32">
        <SectionTitle className="mx-auto max-w-xl">{t('hiw.closing.title', 'Special gifts. Close to home.')}</SectionTitle>
        <div className="relative z-10 mt-5 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <BrandCta href="/discover" testId="hiw-closing-explore">{t('hiw.closing.explore', 'Explore Gifts')}</BrandCta>
          <BrandCta href="/give" variant="outline" testId="hiw-closing-help">{t('hiw.closing.help', 'Help me choose')}</BrandCta>
        </div>
        <Skyline />
      </motion.section>

      {video && <ExampleVideo onClose={() => setVideo(false)} t={t} />}
    </BrandPage>
  );
}
