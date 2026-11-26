'use client';

/**
 * Brand page 03 "Geef het op jouw manier" / "Give it your way" (client pack MASTER V12, 24 Nov 2026). Copy: brand.yourway.* (verbatim,
 * in order). Images: public/brand-pages/03 in filename order (hero, video message, Reveal tiles 01-04). The four Reveal tiles only
 * illustrate the experience; they are not a new sequence and the client's tile art carries no active customer QR code. "Pak zelf een
 * cadeau uit" opens the interactive demo Gift Reveal (/demo-reveal, the real Reveal with sample data, 25 Nov 2026). The hero CTA "Ervaar de
 * Gift Reveal" opens the same demo (Implementation_EN: "Demo CTA opens the existing guest-accessible example Reveal").
 */
import Image from 'next/image';
import { motion } from 'motion/react';
import { PlayCircle, User, Send, Heart } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { BrandPage, BrandHero, BrandCta, SectionTitle, IconCard, REVEAL_VIEWPORT, fadeUp, stagger } from './BrandUI';

const REVEAL_TILES = [
  { n: 1, image: '/brand-pages/03/03_Reveal_01_Voor_jou.webp' },
  { n: 2, image: '/brand-pages/03/04_Reveal_02_Videoboodschap.webp', optional: true, portrait: true },
  { n: 3, image: '/brand-pages/03/05_Reveal_03_Uitpakken.webp' },
  { n: 4, image: '/brand-pages/03/06_Reveal_04_Cadeau.webp' },
];

const words = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sameWords = (a, b) => words(a) === words(b);

export function YourWayPage() {
  const { t } = useLocalization();

  return (
    <BrandPage page="your-way">
      <BrandHero
        image="/brand-pages/03/01_Hero.webp"
        imagePosition="40% center"
        pill={t('brand.yourway.pill')}
        title={t('brand.yourway.hero_title')}
        body={t('brand.yourway.hero_body')}
        cta={<BrandCta href="/demo-reveal" testId="brand-hero-demo-cta">{t('brand.yourway.hero_cta')}</BrandCta>}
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
        className="scroll-mt-4 space-y-4"
        id="brand-yourway-reveal"
        aria-labelledby="brand-yourway-reveal-title"
      >
        <motion.div variants={fadeUp}><SectionTitle id="brand-yourway-reveal-title">{t('brand.yourway.reveal_title')}</SectionTitle></motion.div>
        <ol className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
          {REVEAL_TILES.map((tile) => (
            <motion.li key={tile.n} variants={fadeUp} data-testid="brand-reveal-tile" className="flex flex-col overflow-hidden rounded-2xl bg-[#FDF0EF] ring-1 ring-primary/10">
              <div className="relative aspect-[390/240] w-full bg-[#2a1a12]">
                {tile.portrait ? (
                  // The supplied video-message art is a small portrait (102 x 129): shown whole and sharp, over a blurred, softened copy
                  // of itself that fills the landscape tile, so it reads like the other three tiles (no dark side bars, no upscaling).
                  <>
                    <Image src={tile.image} alt="" fill sizes="240px" className="scale-125 object-cover opacity-90 blur-lg" aria-hidden="true" />
                    <span className="absolute inset-0 bg-[#FDF0EF]/25" aria-hidden="true" />
                    <span className="absolute inset-y-[6%] left-1/2 aspect-[102/129] -translate-x-1/2 overflow-hidden rounded-xl shadow-[0_6px_18px_-6px_rgba(0,0,0,.55)] ring-1 ring-white/60" data-testid="brand-reveal-tile-portrait">
                      <Image src={tile.image} alt="" fill sizes="102px" className="object-cover" />
                    </span>
                  </>
                ) : (
                  <Image src={tile.image} alt="" fill sizes="(min-width: 1024px) 240px, 50vw" className="object-cover" />
                )}
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3 lg:p-4">
                {/* The label wraps beside its number (a long label like "Spannend uitpakken" no longer drops below it). */}
                <p className="flex items-start gap-1.5">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-extrabold text-white" aria-hidden="true">{tile.n}</span>
                  <span className="sr-only">{`0${tile.n}`}</span>
                  <span className="min-w-0 pt-[3px] text-[14px] font-extrabold leading-tight text-navy lg:text-[15px]">
                    {t(`brand.yourway.reveal${tile.n}_label`)}
                    {tile.optional && (
                      <span className="ml-1 inline-block rounded-full bg-white px-2 py-px align-[1px] text-[11px] font-semibold text-foreground/70 ring-1 ring-black/10">{t('brand.yourway.reveal2_optional')}</span>
                    )}
                  </span>
                </p>
                {/* EN tile 03: the spec's label and sentence are the same words ("The excitement of unwrapping"), so it shows once */}
                {!sameWords(t(`brand.yourway.reveal${tile.n}_label`), t(`brand.yourway.reveal${tile.n}_body`)) && (
                  <p className="text-[13px] leading-snug text-foreground/80" data-testid="brand-reveal-tile-body">{t(`brand.yourway.reveal${tile.n}_body`)}</p>
                )}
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
          <BrandCta href="/demo-reveal" className="w-full lg:w-auto lg:min-w-96" testId="brand-demo-cta">
            {t('brand.yourway.demo_cta')}
          </BrandCta>
          <p className="text-[13.5px] text-foreground/70">{t('brand.yourway.demo_note')}</p>
        </div>
      </motion.section>
    </BrandPage>
  );
}
