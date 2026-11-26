'use client';

/**
 * Brand page 01 "Ons verhaal" / "Our story" (client pack MASTER V12, 24 Nov 2026). Copy: brand.story.* (Copy_NL / Copy_EN, verbatim,
 * in order). Images: public/brand-pages/01 in filename order (hero, then the six inspiration tiles). The tiles illustrate ideas, they
 * are not live offers: each opens Discover filtered to the matching existing category.
 */
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'motion/react';
import { Gift, MapPin, ChevronRight } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { BrandPage, BrandHero, BrandCta, SectionTitle, IconCard, REVEAL_VIEWPORT, fadeUp, stagger, cardFocus } from './BrandUI';
import { discoverCategoryHref } from '@/lib/brandPages';
import { cn } from '@/lib/utils';

const IDEAS = [
  { n: 1, image: '/brand-pages/01/02_Verrassingsontbijt.webp', category: 'eat_drink' },
  { n: 2, image: '/brand-pages/01/03_Privewellness.webp', category: 'services_care' },
  { n: 3, image: '/brand-pages/01/04_Bonbonworkshop.webp', category: 'experiences' },
  { n: 4, image: '/brand-pages/01/05_Culinaire_avond.webp', category: 'eat_drink' },
  { n: 5, image: '/brand-pages/01/06_Boeket.webp', category: 'shops' },
  { n: 6, image: '/brand-pages/01/07_Picknick.webp', category: 'eat_drink' },
];

export function OurStoryPage() {
  const { t } = useLocalization();
  return (
    <BrandPage page="story">
      <BrandHero
        image="/brand-pages/01/01_Hero.webp"
        imagePosition="75% center"
        imagePositionLg="center 35%"
        pill={t('brand.story.pill')}
        title={t('brand.story.hero_title')}
        body={t('brand.story.hero_body')}
        cta={<BrandCta href="/discover">{t('brand.story.hero_cta')}</BrandCta>}
      />

      <motion.section variants={fadeUp} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} aria-labelledby="brand-story-everything">
        <IconCard icon={Gift}>
          <SectionTitle id="brand-story-everything">{t('brand.story.everything_title')}</SectionTitle>
          <p className="mt-2 text-[15px] leading-relaxed text-foreground/80 lg:text-base">{t('brand.story.everything_body')}</p>
        </IconCard>
      </motion.section>

      <motion.section variants={stagger} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="space-y-4" aria-labelledby="brand-story-ideas">
        <motion.div variants={fadeUp}><SectionTitle id="brand-story-ideas">{t('brand.story.ideas_title')}</SectionTitle></motion.div>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-5">
          {IDEAS.map((idea) => (
            <motion.li key={idea.n} variants={fadeUp}>
              <Link
                href={discoverCategoryHref(idea.category)}
                data-testid="brand-inspiration-tile"
                className={cn('group relative flex aspect-[4/3] items-end overflow-hidden rounded-2xl bg-[#2a1a12] shadow-sm ring-1 ring-black/5 lg:aspect-[16/10] lg:rounded-3xl', cardFocus)}
              >
                <Image src={idea.image} alt="" fill sizes="(min-width: 1024px) 320px, 50vw" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <span className="relative z-10 flex w-full items-end justify-between gap-1 p-3 lg:p-4">
                  <span className="text-[14px] font-extrabold leading-tight text-white lg:text-lg">{t(`brand.story.idea${idea.n}`)}</span>
                  <ChevronRight className="mb-0.5 size-4 shrink-0 text-white/90" aria-hidden="true" />
                </span>
              </Link>
            </motion.li>
          ))}
        </ul>
      </motion.section>

      <motion.section variants={fadeUp} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} aria-labelledby="brand-story-corner">
        <IconCard icon={MapPin}>
          <SectionTitle id="brand-story-corner">{t('brand.story.corner_title')}</SectionTitle>
          <p className="mt-2 text-[15px] leading-relaxed text-foreground/80 lg:text-base">{t('brand.story.corner_body')}</p>
          <p className="mt-3 text-[15px] font-bold leading-snug text-primary lg:text-base">{t('brand.story.corner_tagline')}</p>
          <div className="mt-5">
            <BrandCta href="/discover" className="w-full sm:w-auto">{t('brand.story.corner_cta')}</BrandCta>
          </div>
        </IconCard>
      </motion.section>
    </BrandPage>
  );
}
