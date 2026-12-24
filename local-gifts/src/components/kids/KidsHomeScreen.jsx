'use client';

/**
 * LocalGifts for Kids: Kids Home (brief P01; phase 0 built the hero and the not-available state, phase 1 the rest).
 *   Hero      same full-width hero as the regular Home (orange via `theme-kids`), "Ga op ontdekking" -> Kids Discover, "Help mij kiezen" ->
 *             the intent sheet. Until parental controls exist (phase 2) the catalogue is for use with an adult (client decision 10 Dec),
 *             stated on the hero.
 *   Intents   "Waar heb jij zin in?" tile row (the mockup), same six choices as the sheet (lib/kids/intents.js).
 *   Occasions "Dagen om naar uit te kijken": the existing occasion pages; in the Kids world the server lists only pages with a
 *             Kids-approved Gift. A tile opens that occasion page in Kids.
 *   Seasonal  the Admin seasonal Home carousel, when the server has Kids Gifts for it.
 *   Evergreen "Leuke dingen dichtbij": the Admin evergreen Home carousel's Kids Gifts, else the approved Kids Gifts near the selected
 *             region; "Bekijk alles" -> Kids Discover.
 * Every section comes from the server (world=kids) and is hidden when it has nothing; no invented content. Phase 2: in child mode the
 * one personal module (a Gift to unwrap > an unfinished surprise; birthday arrives with phase 3) sits in the banner slot under the hero,
 * hidden when there is nothing (child/ChildPersonalModule.jsx). When Kids is off or the region is not live the server returns
 * nothing and this screen shows the "not available" state with a way back.
 * The hero photo is a placeholder until the client supplies the Kids visuals (lib/kids/world.js KIDS_HERO_IMAGE).
 */
import { useId, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ChevronRight, Users } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { GiftCard } from '@/components/discover/GiftCard';
import { useEnsureDefaultReferenceLocation } from '@/hooks/useDiscover';
import { useKidsGifts, useKidsStatus } from '@/hooks/useKids';
import { useOccasionPagesQuery } from '@/hooks/useOccasionPages';
import { useHomeCarousels } from '@/components/home/HomeCarousels';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useWorld } from '@/hooks/useWorld';
import { KIDS_HERO_IMAGE } from '@/lib/kids/world';
import { countdownText, occasionHref, pick, safeImage } from '@/lib/occasionPages';
import { IntentTiles, KidsIntentSheet, useOpenIntent } from './KidsIntentSheet';
import { cn } from '@/lib/utils';
import { ChildModeSwap } from './child/ChildModeSwap';
import { ChildPersonalModule } from './child/ChildPersonalModule';

function ExitLink({ className = '' }) {
  const { t } = useLocalization();
  return (
    <Link href="/home" data-leave-kids="" data-testid="kids-exit" className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[var(--primary-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}>
      <ArrowLeft className="size-4" aria-hidden="true" /> {t('kids.header.exit', 'Back to LocalGifts')}
    </Link>
  );
}

function SectionHeader({ id, title, seeAllHref, seeAllTestId }) {
  const { t } = useLocalization();
  return (
    <div className="flex items-end justify-between gap-3">
      <h2 id={id} className="text-xl font-extrabold text-foreground lg:text-2xl">{title}</h2>
      {seeAllHref && (
        <Link href={seeAllHref} data-testid={seeAllTestId} className="flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-semibold text-[var(--primary-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          {t('kids.common.all', 'See all')} <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

/** A horizontal row of the shared Gift cards (native scroll with snap, focusable for the arrow keys). */
function GiftTrack({ gifts, labelledBy, testId }) {
  return (
    <div
      role="region"
      aria-labelledby={labelledBy}
      tabIndex={0}
      data-testid={testId}
      className="-mx-4 flex snap-x snap-mandatory scroll-pl-4 gap-3 overflow-x-auto px-4 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:mx-0 lg:scroll-pl-0 lg:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {gifts.map((gift) => (
        <div key={gift.id} className="w-[44vw] max-w-52 shrink-0 snap-start sm:w-48" data-testid="kids-gift-card">
          <GiftCard gift={gift} />
        </div>
      ))}
    </div>
  );
}

function OccasionRow() {
  const { t, locale } = useLocalization();
  const { href } = useWorld();
  const headingId = useId();
  const { data: occasions = [], isLoading } = useOccasionPagesQuery();
  if (!isLoading && !occasions.length) return null;
  return (
    <section className="space-y-3" aria-labelledby={headingId} data-testid="kids-occasions">
      <SectionHeader id={headingId} title={t('kids.home.occasion', 'Days to look forward to')} />
      <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] lg:mx-0 lg:px-0 [&::-webkit-scrollbar]:hidden" data-testid="kids-occasions-row">
        {isLoading && !occasions.length
          ? Array.from({ length: 3 }).map((_, i) => <li key={i} className="h-36 w-32 shrink-0 animate-pulse rounded-2xl bg-muted" />)
          : occasions.map((o) => {
            const img = safeImage(o.tile_image_url);
            const days = countdownText(o.countdown_days, t);
            return (
              <li key={o.key} className="w-32 shrink-0 snap-start sm:w-36">
                <Link
                  href={href(occasionHref(o.key))}
                  data-testid={`kids-occasion-${o.key}`}
                  className="group flex h-full flex-col overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/10 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="relative block aspect-[1.25/1] bg-accent">
                    {img && <Image src={img} alt="" fill sizes="144px" className="object-cover transition-transform duration-300 group-hover:scale-105" />}
                  </span>
                  <span className="flex flex-1 flex-col px-2.5 pb-2.5 pt-1.5">
                    <span className="line-clamp-2 text-[13px] font-bold leading-tight text-foreground [overflow-wrap:anywhere]">{pick(o.tile_label, locale)}</span>
                    {days && <span className="text-[12px] font-bold leading-tight text-[var(--primary-text)]">{days}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
      </ul>
    </section>
  );
}

export function KidsHomeScreen() {
  const { t, locale } = useLocalization();
  const { href } = useWorld();
  useEnsureDefaultReferenceLocation();
  const [helpOpen, setHelpOpen] = useState(false);
  const openIntent = useOpenIntent();
  const status = useKidsStatus();
  const live = status.data?.region_live === true;
  const gifts = useKidsGifts({ enabled: live });
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const carousels = useHomeCarousels(referencePoint);
  const seasonalId = useId();
  const evergreenId = useId();

  if (status.isLoading) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-4" data-testid="kids-loading">
        <Skeleton className="h-72 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }

  if (!live) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 px-6 py-16 text-center" data-testid="kids-unavailable">
        <p className="text-lg font-bold text-foreground">
          {status.data?.enabled ? t('kids.common.region_empty', "There's not much to discover here yet.") : t('kids.state.disabled', "This world isn't available right now.")}
        </p>
        {status.isError && (
          <Button variant="outline" className="rounded-full" onClick={() => status.refetch()} data-testid="kids-retry">{t('kids.common.retry', 'Try again')}</Button>
        )}
        {status.data?.enabled && (
          <Link href={href('/discover/location')} className="text-sm font-semibold text-[var(--primary-text)] underline underline-offset-2" data-testid="kids-other-region">{t('kids.common.other_region', 'Choose another region')}</Link>
        )}
        <ExitLink />
      </div>
    );
  }

  const seasonal = carousels.data?.seasonal?.gifts?.length ? carousels.data.seasonal : null;
  const adminEvergreen = carousels.data?.evergreen?.gifts?.length ? carousels.data.evergreen.gifts : null;
  const nearby = gifts.data?.gifts ?? [];
  const evergreen = adminEvergreen ?? nearby;
  const evergreenLoading = !adminEvergreen && gifts.isLoading;
  const pickText = (o) => o?.[locale] ?? o?.nl ?? o?.en ?? '';

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-7 px-4 pb-24 pt-1 lg:max-w-5xl lg:gap-10 lg:px-8 lg:pt-0" data-testid="kids-home">
      <section data-testid="kids-hero" className="relative -mx-4 flex min-h-[calc(100svh-12rem)] flex-col justify-end overflow-hidden bg-[#2b1a0a] px-5 pb-7 pt-24 lg:mx-[calc(50%_-_50vw)] lg:min-h-[calc(100svh-6rem)] lg:px-0 lg:pb-20">
        <Image src={KIDS_HERO_IMAGE} alt="" fill priority sizes="100vw" className="object-cover object-[70%_center]" unoptimized data-testid="kids-hero-image" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent lg:bg-gradient-to-r lg:from-black/80 lg:via-black/45 lg:to-transparent" />
        <div className="relative z-10 max-w-xl lg:mx-auto lg:w-full lg:max-w-5xl lg:px-8">
          <div className="lg:max-w-xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/90">{t('kids.home.eyebrow', 'LITTLE PEOPLE. BIG MOMENTS.')}</p>
            <h1 className="mt-3 text-[34px] font-extrabold leading-[1.08] tracking-tight text-white lg:text-6xl">{t('kids.home.title', "There's so much fun to discover.")}</h1>
            <p className="mt-4 text-[15px] leading-snug text-white/90 lg:text-lg">{t('kids.home.body', 'Discover gifts, fun places and adventures. For you, to share, or for someone you love.')}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white" data-testid="kids-supervised">
              <Users className="size-3.5" aria-hidden="true" /> {t('kids.gift.supervised', 'With an adult')}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href={href('/discover')} onClick={() => useDiscoverStore.getState().reset()} data-testid="kids-discover" className={cn(buttonVariants({ size: 'lg' }), 'h-14 gap-2 rounded-full px-6 font-bold')}>
                {t('kids.home.discover', 'Start exploring')} <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                data-testid="kids-help"
                className="inline-flex h-14 items-center gap-2 rounded-full border-2 border-white bg-white/10 px-6 text-base font-bold text-white backdrop-blur-sm transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {t('kids.home.help', 'Help me choose')}
              </button>
            </div>
          </div>
        </div>
      </section>

      <ChildModeSwap child={<ChildPersonalModule />}>{null}</ChildModeSwap>

      <section className="space-y-3" aria-labelledby="kids-intents-title">
        <h2 id="kids-intents-title" className="text-xl font-extrabold text-foreground lg:text-2xl">{t('kids.home.intent.title', 'What sounds fun to you?')}</h2>
        <IntentTiles onPick={openIntent} />
      </section>

      <OccasionRow />

      {seasonal && (
        <section className="space-y-3" aria-labelledby={seasonalId} data-testid="kids-seasonal">
          <SectionHeader id={seasonalId} title={pickText(seasonal.title)} seeAllHref={href('/discover')} />
          <GiftTrack gifts={seasonal.gifts} labelledBy={seasonalId} testId="kids-seasonal-row" />
        </section>
      )}

      {(evergreenLoading || evergreen.length > 0 || gifts.isError) && (
        <section id="kids-gifts" className="scroll-mt-4 space-y-3" data-testid="kids-gifts" aria-labelledby={evergreenId}>
          <SectionHeader id={evergreenId} title={t('kids.home.evergreen', 'Fun things nearby')} seeAllHref={href('/discover')} seeAllTestId="kids-gifts-all" />
          {evergreenLoading ? (
            <div className="flex gap-3"><Skeleton className="h-56 w-44 rounded-2xl" /><Skeleton className="h-56 w-44 rounded-2xl" /></div>
          ) : evergreen.length ? (
            <GiftTrack gifts={evergreen} labelledBy={evergreenId} testId="kids-gift-grid" />
          ) : (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">{t('kids.common.error', 'Something went wrong. Let’s try again.')}</p>
              <Button variant="outline" className="rounded-full" onClick={() => gifts.refetch()}>{t('kids.common.retry', 'Try again')}</Button>
            </div>
          )}
        </section>
      )}

      <ExitLink className="self-center" />
      <KidsIntentSheet open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  );
}
