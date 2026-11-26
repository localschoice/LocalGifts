'use client';

/**
 * Brand page 02 "Om te geven én te beleven" / "To give and enjoy" (client pack MASTER V12, 24 Nov 2026). Copy: brand.give.*
 * (verbatim, in order). Images: public/brand-pages/02 in filename order (hero, Voor jezelf, Voor een ander, Samen). Choice / Surprise
 * are the product labels Zelf kiezen / Verrassing. The four category tiles keep their labels unchanged, reuse Discover's own category
 * icons and colours (DiscoverShell QUICK_CATEGORY_ICONS / CATEGORY_COLORS) and open Discover filtered to that category.
 */
import Link from 'next/link';
import { CATEGORY_COLORS } from '@/lib/categoryColors';
import Image from 'next/image';
import { motion } from 'motion/react';
import { User, Gift, Users, ShoppingBag, Utensils, Ticket, Flower2, Wallet, Sparkles, Smartphone } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { BrandPage, BrandHero, BrandCta, SectionTitle, REVEAL_VIEWPORT, fadeUp, stagger, cardFocus } from './BrandUI';
import { discoverCategoryHref } from '@/lib/brandPages';
import { cn } from '@/lib/utils';

const MOMENTS = [
  { key: 'self', icon: User, image: '/brand-pages/02/02_Voor_jezelf.webp' },
  { key: 'other', icon: Gift, image: '/brand-pages/02/03_Voor_een_ander.webp' },
  { key: 'together', icon: Users, image: '/brand-pages/02/04_Samen.webp' },
];

const CATEGORIES = [
  { key: 'shops', giftCategory: 'shops', icon: ShoppingBag, tint: CATEGORY_COLORS.shops.tint, color: CATEGORY_COLORS.shops.icon },
  { key: 'eat_drink', giftCategory: 'eat_drink', icon: Utensils, tint: CATEGORY_COLORS.eat_drink.tint, color: CATEGORY_COLORS.eat_drink.icon },
  { key: 'experiences', giftCategory: 'experiences', icon: Ticket, tint: CATEGORY_COLORS.experiences.tint, color: CATEGORY_COLORS.experiences.icon },
  { key: 'services', giftCategory: 'services_care', icon: Flower2, tint: CATEGORY_COLORS.services_care.tint, color: CATEGORY_COLORS.services_care.icon },
];

export function GiveAndEnjoyPage() {
  const { t } = useLocalization();
  return (
    <BrandPage page="give">
      <BrandHero
        image="/brand-pages/02/01_Hero.webp"
        imagePosition="85% center"
        imagePositionLg="center 40%"
        pill={t('brand.give.pill')}
        title={t('brand.give.hero_title')}
        body={t('brand.give.hero_body')}
        cta={<BrandCta href="/discover">{t('brand.give.hero_cta')}</BrandCta>}
      />

      {/* For yourself / For someone else / Together: warm photographic cards, as in the approved style. */}
      <motion.ul variants={stagger} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="grid gap-3 lg:grid-cols-3 lg:gap-5">
        {MOMENTS.map(({ key, icon: Icon, image }) => (
          <motion.li key={key} variants={fadeUp} className="relative flex min-h-40 overflow-hidden rounded-3xl bg-[#5a3219] shadow-sm lg:min-h-0 lg:flex-col">
            <div className="relative w-[38%] shrink-0 lg:aspect-[16/10] lg:w-full">
              <Image src={image} alt="" fill sizes="(min-width: 1024px) 320px, 38vw" className="object-cover" />
              <span className="absolute inset-y-0 right-0 w-10 bg-gradient-to-r from-transparent to-[#5a3219] lg:inset-x-0 lg:bottom-0 lg:top-auto lg:h-10 lg:w-full lg:bg-gradient-to-b" />
            </div>
            <article className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 bg-gradient-to-br from-[#7a4826] to-[#5a3219] p-4 text-white lg:justify-start lg:p-5">
              <span className="flex items-center gap-2">
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <h2 className="text-[18px] font-extrabold leading-tight lg:text-xl">{t(`brand.give.${key}_title`)}</h2>
              </span>
              <p className="text-[13.5px] leading-snug text-white/90 lg:text-[15px]">{t(`brand.give.${key}_body`)}</p>
            </article>
          </motion.li>
        ))}
      </motion.ul>

      {/* Choice / Surprise */}
      <motion.section variants={stagger} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="space-y-4" aria-labelledby="brand-give-choice">
        <motion.div variants={fadeUp}><SectionTitle id="brand-give-choice">{t('brand.give.choice_title')}</SectionTitle></motion.div>
        <div className="grid gap-3 sm:grid-cols-2 lg:gap-5">
          {[
            { key: 'choice', icon: Wallet },
            { key: 'surprise', icon: Sparkles },
          ].map(({ key, icon: Icon }) => (
            <motion.div key={key} variants={fadeUp} className="flex items-start gap-3.5 rounded-3xl bg-[#FDF0EF] p-5 ring-1 ring-primary/10">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-primary ring-1 ring-primary/20">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-extrabold leading-tight text-navy">{t(`brand.give.${key}_label`)}</h3>
                <p className="mt-1 text-[14.5px] leading-snug text-foreground/80">{t(`brand.give.${key}_body`)}</p>
              </div>
            </motion.div>
          ))}
        </div>
        <motion.p variants={fadeUp} className="flex items-start gap-2 text-[14.5px] leading-snug text-foreground/80">
          <Smartphone className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          {t('brand.give.choice_note')}
        </motion.p>
      </motion.section>

      {/* Categories */}
      <motion.section variants={stagger} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="space-y-4" aria-labelledby="brand-give-smile">
        <motion.div variants={fadeUp}><SectionTitle id="brand-give-smile">{t('brand.give.smile_title')}</SectionTitle></motion.div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:gap-5">
          {CATEGORIES.map(({ key, giftCategory, icon: Icon, tint, color }) => (
            <motion.li key={key} variants={fadeUp}>
              <Link
                href={discoverCategoryHref(giftCategory)}
                data-testid="brand-category-tile"
                className={cn('flex h-full flex-col items-center justify-center gap-2 rounded-2xl px-2 py-5 text-center transition-colors lg:py-7', tint, cardFocus)}
              >
                <Icon className={cn('size-9 lg:size-10', color)} strokeWidth={1.8} aria-hidden="true" />
                <span className="text-[15px] font-extrabold leading-tight text-navy">{t(`brand.give.cat.${key}`)}</span>
              </Link>
            </motion.li>
          ))}
        </ul>
        <motion.div variants={fadeUp} className="pt-2">
          <BrandCta href="/give" className="w-full">{t('brand.give.smile_cta')}</BrandCta>
        </motion.div>
      </motion.section>
    </BrandPage>
  );
}
