'use client';

/**
 * Give - tab entry screen (what the bottom nav's "Give" tab opens). Final visual update per the client's approved mockup, 20 Nov 2026:
 *   1. Hero: the supplied gift-box photo (`/give-home/hero-box.jpg`, text-free production artwork) as the background, with the existing
 *      eyebrow / headline / sub and the red "Help me kiezen" CTA as real UI on its light left side.
 *   2. "Binnenkort iets te vieren?" below the hero: the occasion cards in a horizontal scrollable row (GiveHeroWidgets).
 *   3. "Jouw cadeaukalender" below that, opening the existing calendar.
 *   4. The supplied red ribbon (`/give-home/ribbon.jpg`) at the bottom of the content, directly above the bottom navigation.
 * Dec 2026 (brief "Geven | UI & Stories Update V2"): a lower hero (more content above the fold) whose photo follows the annual hero
 * calendar (lib/giveHero.js; only the image changes), the Stories row "Maak er een moment van" directly under it (GiveStoriesRow), then
 * "Iets te vieren?", the calendar and the invitation card.
 * Copy, CTA and navigation are unchanged. The three short reasons and the "I know what I want" card are not part of the approved mockup
 * and are no longer shown (Discover stays one tap away in the bottom navigation).
 */
import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'motion/react';
import { WandSparkles, ChevronRight } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiveHeroWidgets } from './GiveHeroWidgets';
import { GiveStoriesRow } from './GiveStoriesRow';
import { HERO_IMAGES, resolveGiveHero } from '@/lib/giveHero';
import { THEME_CALENDAR_V3, THEME_POSITION_BY_PLACEMENT, giveThemeImage } from '@/lib/themeBanners';
import { useHomeCarousels } from '@/components/home/HomeCarousels';
import { useDiscoverStore } from '@/stores/discoverStore';

const noopSubscribe = () => () => {};
// The moment depends on today's date, so it is chosen in the browser (the page may have been prerendered on another day); until then the
// hero shows its plain background. `weather` is the hook for an exceptional-weather feed (none connected yet).
function useHeroMoment(weather = null) {
  return useSyncExternalStore(noopSubscribe, () => resolveGiveHero(new Date(), { weather }), () => null);
}

export function GiveEntryScreen() {
  const { t } = useLocalization();
  const moment = useHeroMoment();
  // Theme Calendar V3 (preview flag): the hero follows the campaign Home shows right now (same request, same place), else the hero
  // calendar's moment, with the client's banner art. Only the image changes; copy and "Help me kiezen" stay as they are.
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const { data: carousels } = useHomeCarousels(referencePoint, { enabled: THEME_CALENDAR_V3 });
  const campaignTheme = carousels?.seasonal?.gifts?.length ? carousels.seasonal.theme_key ?? null : null;
  const themeSrc = THEME_CALENDAR_V3 && moment && moment !== 'snow' ? giveThemeImage({ campaignTheme, heroMoment: moment }) : null;
  const heroImage = themeSrc ? { src: themeSrc, position: THEME_POSITION_BY_PLACEMENT.give } : moment ? HERO_IMAGES[moment] : null;

  return (
    <div className="flex min-h-full w-full flex-col bg-[#FCF8F3]">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 px-4 pt-1 lg:max-w-5xl lg:gap-5 lg:px-8 lg:pt-4">
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          data-testid="give-hero"
          data-hero-moment={moment ?? ''}
          data-hero-theme={themeSrc ? themeSrc.split('/')[2] : undefined}
          className="theme-light relative -mx-4 min-h-[224px] overflow-hidden bg-[#FCEEE3] sm:min-h-[272px] lg:mx-0 lg:min-h-[320px] lg:rounded-3xl lg:ring-1 lg:ring-black/5"
        >
          {heroImage && (
            <Image
              key={heroImage.src}
              src={heroImage.src}
              alt=""
              fill
              priority
              sizes="(min-width: 1024px) 1024px, 100vw"
              className={`object-cover ${heroImage.position}`}
              data-testid="give-hero-photo"
            />
          )}
          {/* keeps the copy readable on the photo's light left side at every width */}
          <div aria-hidden="true" className="absolute inset-y-0 left-0 w-[70%] bg-gradient-to-r from-[#FCEEE3]/85 via-[#FCEEE3]/45 to-transparent sm:w-[60%]" />

          <div className="relative z-10 flex max-w-[58%] flex-col px-4 py-4 sm:max-w-[56%] sm:px-8 sm:py-7 lg:max-w-[48%] lg:px-12 lg:py-9">
            <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-primary">{t('give.home.eyebrow', 'GIVE LOCAL')}</p>
            <h1 className="mt-1.5 text-[22px] font-[800] min-[360px]:text-[24px] leading-[1.08] tracking-[-0.03em] text-navy [overflow-wrap:anywhere] sm:text-[34px] lg:text-[42px] lg:leading-[1.05]">
              {t('give.home.title', 'Give something to look forward to.')}
            </h1>
            <p className="mt-1.5 text-[14px] leading-snug text-neutral-700 sm:text-base lg:mt-3 lg:text-[18px]">{t('give.home.sub', 'Find a local gift that feels just right.')}</p>
            <Link
              href="/give/wish"
              data-testid="give-help-me-choose"
              className="group mt-3 inline-flex h-11 w-fit max-w-full items-center justify-center gap-1.5 rounded-2xl bg-primary px-5 text-[16px] font-bold text-primary-foreground shadow-md transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:h-12 sm:text-lg lg:mt-5"
            >
              <WandSparkles className="hidden size-6 lg:block" aria-hidden="true" />
              <span className="whitespace-nowrap">{t('give.home.cta', 'Help me choose')}</span>
              <ChevronRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5 sm:size-5" aria-hidden="true" />
            </Link>
          </div>
        </motion.section>

        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 }} className="[&:not(:has(section))]:hidden">
          <GiveStoriesRow />
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
          <GiveHeroWidgets className="lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start" />
        </motion.div>
      </div>

      {/* The supplied red ribbon, full width at the bottom of the content; the bottom padding keeps it just above the fixed bottom nav. */}
      <div className="relative mt-4 aspect-[1536/166] w-full lg:mt-8 lg:aspect-auto lg:h-24 dark:hidden" data-testid="give-ribbon" aria-hidden="true">
        <Image src="/give-home/ribbon.jpg" alt="" fill sizes="100vw" className="object-cover mix-blend-multiply" />
      </div>
      <div className="h-20 lg:h-6" aria-hidden="true" />
    </div>
  );
}
