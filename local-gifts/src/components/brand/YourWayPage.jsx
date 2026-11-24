'use client';

/**
 * Brand page 03 "Geef het op jouw manier" / "Give it your way" (client pack MASTER V12, 24 Nov 2026). Copy: brand.yourway.* (verbatim,
 * in order). Images: public/brand-pages/03 in filename order (hero, video message, Reveal tiles 01-04). The four Reveal tiles only
 * illustrate the experience; they are not a new sequence and the client's tile art carries no active customer QR code. "Pak zelf een
 * cadeau uit" opens the recorded example Reveal (BrandDemoReveal); the hero CTA scrolls to the Reveal section of this page.
 */
import { useState } from 'react';
import Image from 'next/image';
import { motion, useReducedMotion } from 'motion/react';
import { PlayCircle, User, Send, Heart } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { BrandPage, BrandHero, BrandCta, SectionTitle, IconCard, REVEAL_VIEWPORT, fadeUp, stagger } from './BrandUI';
import { BrandDemoReveal } from './BrandDemoReveal';

const REVEAL_TILES = [
  { n: 1, image: '/brand-pages/03/03_Reveal_01_Voor_jou.webp' },
  { n: 2, image: '/brand-pages/03/04_Reveal_02_Videoboodschap.webp', optional: true },
  { n: 3, image: '/brand-pages/03/05_Reveal_03_Uitpakken.webp' },
  { n: 4, image: '/brand-pages/03/06_Reveal_04_Cadeau.webp' },
];

export function YourWayPage() {
  const { t } = useLocalization();
  const reduceMotion = useReducedMotion();
  const [demoOpen, setDemoOpen] = useState(false);

  function goToReveal() {
    const el = document.getElementById('brand-yourway-reveal');
    if (!el) return;
    el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
  }

  return (
    <BrandPage page="your-way">
      <BrandHero
        image="/brand-pages/03/01_Hero.webp"
        imagePosition="70% center"
        pill={t('brand.yourway.pill')}
        title={t('brand.yourway.hero_title')}
        body={t('brand.yourway.hero_body')}
        cta={<BrandCta onClick={goToReveal}>{t('brand.yourway.hero_cta')}</BrandCta>}
      />

      {/* No one gives quite like you: the personal card / video message. */}
      <motion.section
        variants={fadeUp}
        initial="hidden"
        whileInView="visible"
        viewport={REVEAL_VIEWPORT}
        aria-labelledby="brand-yourway-personal"
        className="overflow-hidden rounded-3xl bg-[#FDF0EF] ring-1 ring-primary/10 lg:grid lg:grid-cols-2"
      >
        <div className="relative aspect-[754/328] w-full lg:aspect-auto lg:min-h-64">
          <Image src="/brand-pages/03/02_Persoonlijke_videoboodschap.webp" alt="" fill sizes="(min-width: 1024px) 512px, 100vw" className="object-cover" />
        </div>
        <div className="flex items-start gap-3.5 p-5 lg:p-8">
          <PlayCircle className="mt-0.5 size-8 shrink-0 text-primary" strokeWidth={1.8} aria-hidden="true" />
          <div className="min-w-0">
            <SectionTitle id="brand-yourway-personal">{t('brand.yourway.personal_title')}</SectionTitle>
            <p className="mt-2 text-[15px] leading-relaxed text-foreground/80 lg:text-base">{t('brand.yourway.personal_body')}</p>
          </div>
        </div>
      </motion.section>

      {/* You decide how to give */}
      <motion.section variants={stagger} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="space-y-4" aria-labelledby="brand-yourway-how">
        <motion.div variants={fadeUp}><SectionTitle id="brand-yourway-how">{t('brand.yourway.how_title')}</SectionTitle></motion.div>
        <div className="grid gap-3 sm:grid-cols-2 lg:gap-5">
          {[
            { key: 'self', icon: User },
            { key: 'send', icon: Send },
          ].map(({ key, icon: Icon }) => (
            <motion.div key={key} variants={fadeUp} className="flex items-start gap-3.5 rounded-3xl bg-[#FDF0EF] p-5 ring-1 ring-primary/10">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-primary ring-1 ring-primary/20">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-extrabold leading-tight text-navy">{t(`brand.yourway.${key}_label`)}</h3>
                <p className="mt-1 text-[14.5px] leading-snug text-foreground/80">{t(`brand.yourway.${key}_body`)}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </motion.section>

      {/* The Reveal, illustrated in four tiles. */}
      <motion.section
        variants={stagger}
        initial="hidden"
        whileInView="visible"
        viewport={REVEAL_VIEWPORT}
        className="scroll-mt-4 space-y-4 focus:outline-none"
        id="brand-yourway-reveal"
        tabIndex={-1}
        aria-labelledby="brand-yourway-reveal-title"
      >
        <motion.div variants={fadeUp}><SectionTitle id="brand-yourway-reveal-title">{t('brand.yourway.reveal_title')}</SectionTitle></motion.div>
        <ol className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
          {REVEAL_TILES.map((tile) => (
            <motion.li key={tile.n} variants={fadeUp} data-testid="brand-reveal-tile" className="flex flex-col overflow-hidden rounded-2xl bg-[#FDF0EF] ring-1 ring-primary/10">
              <div className="relative aspect-[390/240] w-full bg-[#2a1a12]">
                <Image src={tile.image} alt="" fill sizes="(min-width: 1024px) 240px, 50vw" className={tile.optional ? 'object-contain' : 'object-cover'} />
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3 lg:p-4">
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-extrabold text-white" aria-hidden="true">{tile.n}</span>
                  <span className="sr-only">{`0${tile.n}`}</span>
                  <span className="text-[14px] font-extrabold leading-tight text-navy lg:text-[15px]">{t(`brand.yourway.reveal${tile.n}_label`)}</span>
                  {tile.optional && (
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-foreground/70 ring-1 ring-black/10">{t('brand.yourway.reveal2_optional')}</span>
                  )}
                </p>
                <p className="text-[13px] leading-snug text-foreground/80">{t(`brand.yourway.reveal${tile.n}_body`)}</p>
              </div>
            </motion.li>
          ))}
        </ol>
        <motion.p variants={fadeUp} className="text-[14.5px] leading-snug text-foreground/80">{t('brand.yourway.reveal_note')}</motion.p>
      </motion.section>

      {/* What does it feel like + the demo */}
      <motion.section variants={fadeUp} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} aria-labelledby="brand-yourway-feel" className="space-y-4">
        <IconCard icon={Heart}>
          <SectionTitle id="brand-yourway-feel">{t('brand.yourway.feel_title')}</SectionTitle>
          <p className="mt-2 text-[15px] leading-relaxed text-foreground/80 lg:text-base">{t('brand.yourway.feel_body')}</p>
        </IconCard>
        <div className="flex flex-col items-center gap-2 text-center">
          <BrandCta onClick={() => setDemoOpen(true)} className="w-full lg:w-auto lg:min-w-96" testId="brand-demo-cta" aria-haspopup="dialog">
            {t('brand.yourway.demo_cta')}
          </BrandCta>
          <p className="text-[13.5px] text-foreground/70">{t('brand.yourway.demo_note')}</p>
        </div>
      </motion.section>

      <BrandDemoReveal open={demoOpen} onClose={() => setDemoOpen(false)} t={t} />
    </BrandPage>
  );
}
