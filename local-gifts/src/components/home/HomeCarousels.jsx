'use client';

/**
 * #37 (client, 24 Nov 2026) - exactly two horizontal Gift carousels on Home: the seasonal "Verras iemand met [gelegenheid]" row and
 * the evergreen "Cadeaus om blij van te worden" row. Both come from `GET /api/lg/home/carousels` (migration 238): Admin picks the
 * LIVE Gifts and their order, the server picks the season by today's Amsterdam date and returns null for a row with no eligible
 * Gift, which is then simply not rendered. No extra banner.
 *
 * Cards (25 Nov 2026, approved mockup p.4): the Gift card look (photo or voucher art, heart, name, business, price, type badge) in the
 * mockup's density: three cards across a phone, the full Gift name, the business name only and the price right below it.
 *
 * The seasonal header can carry a background image (Christmas: the client's garland, /home/carousel-kerst.jpg). The heading,
 * subtitle and "Bekijk alles" stay live text on top of it; the image holds no text.
 */
import { useId } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Heart, TreePine, ImageOff } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { FavoriteHeart } from '@/components/discover/FavoriteHeart';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { THEME_CALENDAR_V3, THEME_POSITION_BY_PLACEMENT, themeImage } from '@/lib/themeBanners';
import { giftDetailHref, cardPriceLabel } from '@/lib/giftAmounts';
import { formatEuro } from '@/lib/formatCustomer';
import { useLocalization } from '@/providers/LocalizationProvider';

// A small icon before the seasonal heading, per season key (the approved mockup shows a tree for Christmas).
const SEASON_ICONS = { kerst: TreePine };

export function useHomeCarousels(referencePoint, { enabled = true } = {}) {
  return useQuery({
    enabled,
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
      className={`flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full text-[13px] font-semibold text-primary sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${light ? 'bg-white/70 px-2 py-0.5 backdrop-blur-sm' : 'pb-0.5'}`}
    >
      {t('home.carousel.see_all', 'See all')} <ChevronRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

/** One carousel card: the shared Gift card's look, compact. Carousel Gifts are LIVE by definition, so no unavailable overlay. */
function CarouselGiftCard({ gift }) {
  const { t, locale } = useLocalization();
  const title = (locale === 'nl' ? gift.title_nl || gift.title_en : gift.title_en || gift.title_nl) || '';
  const imageUrl = resolveGiftImageUrl(gift);
  return (
    <Link
      href={giftDetailHref(gift)}
      className="group flex h-full flex-col overflow-hidden rounded-xl bg-background shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
        {isVoucherGift(gift) ? (
          <VoucherFill gift={gift} locale={locale} />
        ) : imageUrl ? (
          <Image src={imageUrl} alt={title} fill sizes="(min-width: 1024px) 200px, 34vw" className="object-cover transition-transform duration-300 group-hover:scale-105" unoptimized />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/30"><ImageOff className="size-7" aria-hidden="true" /></div>
        )}
        <FavoriteHeart targetType="gift" targetId={gift.id} className="absolute right-1.5 top-1.5" />
      </div>
      <div className="flex flex-1 flex-col px-1.5 pb-2 pt-1.5 sm:px-2">
        <p className="line-clamp-2 hyphens-auto text-[12px] font-bold sm:text-[12.5px] leading-[1.2] tracking-[-0.01em] text-navy [overflow-wrap:anywhere]" data-testid="home-carousel-card-title">{title}</p>
        {gift.location?.name && <p className="mt-0.5 truncate text-[11px] leading-4 text-muted-foreground" data-testid="home-carousel-card-business">{gift.location.name}</p>}
        <p className="mt-1 text-[15px] font-extrabold leading-5 text-foreground" data-testid="home-carousel-card-price">{cardPriceLabel(gift, formatEuro)}</p>
        <span className="mt-1 w-fit rounded-md bg-accent px-1.5 py-0.5 text-[10.5px] font-semibold leading-4 text-accent-foreground">
          {gift.type === 'offer' ? t('gift.card.offer_badge', 'Offer') : t('gift.card.value_badge', 'Value')}
        </span>
      </div>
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
      className="-mx-4 flex snap-x snap-mandatory scroll-pl-4 gap-2 overflow-x-auto sm:gap-3 px-4 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:mx-0 lg:scroll-pl-0 lg:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {gifts.map((gift) => (
        // Phones: three cards across (screen minus the 2 x 16 px edges and two 8 px gaps), as the mockup.
        <div key={gift.id} className="w-[calc((100vw-3rem)/3)] shrink-0 snap-start sm:w-40 lg:w-44" data-testid="home-carousel-card">
          <CarouselGiftCard gift={gift} />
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
  // Theme Calendar V3 (preview flag): the running campaign's banner from the client pack; otherwise Admin's background image.
  const themeBg = THEME_CALENDAR_V3 ? themeImage(carousel.theme_key, 'home') : null;
  const bg = themeBg ?? carousel.background_image_url;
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
            className={`object-cover ${themeBg ? THEME_POSITION_BY_PLACEMENT.home : 'object-[60%_top]'}`}
            data-testid="home-carousel-background"
            data-theme={themeBg ? carousel.theme_key : undefined}
          />
        )}
        {/* the pack's artwork has its subject on the right: the soft cream wash keeps the title readable on the left */}
        {themeBg && <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#FBF5EF]/90 via-[#FBF5EF]/55 to-transparent" />}
        <div className={`relative ${bg ? 'flex min-h-[9.5rem] flex-col justify-end px-4 pb-4 pt-14 sm:min-h-[11rem] sm:px-6 sm:pt-16 lg:min-h-[13rem]' : ''}`}>
          {/* Mockup: "Bekijk alles" on the heading's line, the subtitle below across the full width. */}
          <div className="flex items-end justify-between gap-3">
            <h2 id={headingId} className="flex min-w-0 items-center gap-1.5 text-[22px] font-extrabold leading-[1.1] text-navy lg:text-2xl">
              {Icon && <Icon className="size-6 shrink-0 text-primary" aria-hidden="true" />}
              <span>{pick(carousel.title)}</span>
            </h2>
            <SeeAll href={carousel.see_all_href} light={!!bg} />
          </div>
          {subtitle && <p className="mt-1 max-w-[17rem] text-sm leading-snug text-foreground/75 sm:max-w-none">{subtitle}</p>}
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
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="flex min-w-0 items-center gap-1.5 text-[16px] font-extrabold leading-tight tracking-[-0.015em] text-navy sm:text-xl lg:text-2xl">
            <Heart className="size-5 shrink-0 text-primary sm:size-6" aria-hidden="true" />
            <span>{pick(carousel.title)}</span>
          </h2>
          <SeeAll href={carousel.see_all_href} />
        </div>
        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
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
