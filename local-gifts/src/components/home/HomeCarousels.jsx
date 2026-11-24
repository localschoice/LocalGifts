'use client';

/**
 * #37 (client, 24 Nov 2026) - exactly two horizontal Gift carousels on Home: the seasonal "Verras iemand met [gelegenheid]" row and
 * the evergreen "Cadeaus om blij van te worden" row. Both come from `GET /api/lg/home/carousels` (migration 238): Admin picks the
 * LIVE Gifts and their order, the server picks the season by today's Amsterdam date and returns null for a row with no eligible
 * Gift, which is then simply not rendered. Cards are the shared Discover `GiftCard`; no extra banner.
 *
 * The seasonal header can carry a background image (Christmas: the client's garland, /home/carousel-kerst.jpg). The heading,
 * subtitle and "Bekijk alles" stay live text on top of it; the image holds no text.
 */
import { useId } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Heart, TreePine } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { GiftCard } from '@/components/discover/GiftCard';
import { useLocalization } from '@/providers/LocalizationProvider';

// A small icon before the seasonal heading, per season key (the approved mockup shows a tree for Christmas).
const SEASON_ICONS = { kerst: TreePine };

export function useHomeCarousels(referencePoint) {
  return useQuery({
    queryKey: ['home-carousels', referencePoint?.lat ?? null, referencePoint?.lng ?? null],
    queryFn: () =>
      lgCustomerApi.homeCarousels({ lat: referencePoint?.lat, lng: referencePoint?.lng }).then((res) => res.data),
    staleTime: 60_000,
  });
}

function SeeAll({ href, light }) {
  const { t } = useLocalization();
  return (
    <Link
      href={href || '/discover'}
      data-testid="home-carousel-see-all"
      className={`flex shrink-0 items-center gap-0.5 rounded-full text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${light ? 'bg-white/70 px-2 py-0.5 backdrop-blur-sm' : 'pb-0.5'}`}
    >
      {t('home.carousel.see_all', 'See all')} <ChevronRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

function CarouselTrack({ gifts, labelledBy }) {
  return (
    // Native horizontal scroll with snap: swipe on touch, shift+wheel / trackpad on desktop, and the track itself is focusable so the
    // arrow keys scroll it. -mx-4/px-4 lets the row run to the screen edge on phones without widening the page.
    <div
      role="region"
      aria-labelledby={labelledBy}
      tabIndex={0}
      className="-mx-4 flex snap-x snap-mandatory scroll-pl-4 gap-3 overflow-x-auto px-4 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:mx-0 lg:scroll-pl-0 lg:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {gifts.map((gift) => (
        <div key={gift.id} className="w-40 shrink-0 snap-start sm:w-44 lg:w-52" data-testid="home-carousel-card">
          <GiftCard gift={gift} />
        </div>
      ))}
    </div>
  );
}

function SeasonalCarousel({ carousel }) {
  const { locale } = useLocalization();
  const headingId = useId();
  const pick = (o) => o?.[locale] ?? o?.nl ?? o?.en ?? '';
  const Icon = SEASON_ICONS[carousel.key];
  const bg = carousel.background_image_url;
  const subtitle = pick(carousel.subtitle);
  return (
    <section className="space-y-3" data-testid="home-carousel-seasonal" data-carousel-key={carousel.key} aria-labelledby={headingId}>
      <div className={`relative overflow-hidden rounded-2xl ${bg ? '-mx-4 rounded-none bg-[#FBF5EF] sm:mx-0 sm:rounded-2xl' : ''}`}>
        {bg && (
          <Image
            src={bg}
            alt=""
            aria-hidden="true"
            fill
            sizes="(min-width: 1024px) 64rem, 100vw"
            className="object-cover object-[60%_top]"
            data-testid="home-carousel-background"
          />
        )}
        <div className={`relative flex items-end justify-between gap-3 ${bg ? 'min-h-[9.5rem] px-4 pb-4 pt-14 sm:min-h-[11rem] sm:px-6 sm:pt-16 lg:min-h-[13rem]' : ''}`}>
          <div className="min-w-0">
            <h2 id={headingId} className="flex items-center gap-1.5 text-xl font-extrabold leading-tight text-navy lg:text-2xl">
              {Icon && <Icon className="size-6 shrink-0 text-primary" aria-hidden="true" />}
              <span>{pick(carousel.title)}</span>
            </h2>
            {subtitle && <p className="mt-0.5 max-w-[16rem] text-sm text-foreground/75 sm:max-w-none">{subtitle}</p>}
          </div>
          <SeeAll href={carousel.see_all_href} light={!!bg} />
        </div>
      </div>
      <CarouselTrack gifts={carousel.gifts} labelledBy={headingId} />
    </section>
  );
}

function EvergreenCarousel({ carousel }) {
  const { locale } = useLocalization();
  const headingId = useId();
  const pick = (o) => o?.[locale] ?? o?.nl ?? o?.en ?? '';
  const subtitle = pick(carousel.subtitle);
  return (
    <section className="space-y-3" data-testid="home-carousel-evergreen" data-carousel-key={carousel.key} aria-labelledby={headingId}>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="flex items-center gap-1.5 text-xl font-extrabold leading-tight text-navy lg:text-2xl">
            <Heart className="size-6 shrink-0 text-primary" aria-hidden="true" />
            <span>{pick(carousel.title)}</span>
          </h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <SeeAll href={carousel.see_all_href} />
      </div>
      <CarouselTrack gifts={carousel.gifts} labelledBy={headingId} />
    </section>
  );
}

/** Both rows, seasonal first. Renders nothing while loading, on error, or when the server hides a row (null). */
export function HomeCarousels({ referencePoint }) {
  const { data } = useHomeCarousels(referencePoint);
  const seasonal = data?.seasonal?.gifts?.length ? data.seasonal : null;
  const evergreen = data?.evergreen?.gifts?.length ? data.evergreen : null;
  if (!seasonal && !evergreen) return null;
  return (
    <div className="flex flex-col gap-7 lg:gap-10" data-testid="home-carousels">
      {seasonal && <SeasonalCarousel carousel={seasonal} />}
      {evergreen && <EvergreenCarousel carousel={evergreen} />}
    </div>
  );
}
