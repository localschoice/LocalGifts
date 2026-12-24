'use client';

/**
 * TASK 23 — the Gift card, matching mock 001's own layout: image with
 * type badge (Offer/Value) + heart overlay, title, location name, rating +
 * distance, price. Reused by Discover Gifts/Search (Part B/D) AND Place
 * Detail's "Gifts from this place" strip (Part H) — one component, per the
 * task brief's own instruction not to build a second one.
 */
import { giftTitle } from '@/lib/giftTitle';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import Link from 'next/link';
import Image from 'next/image';
import { Star, ImageOff } from 'lucide-react';
import { FavoriteHeart } from './FavoriteHeart';
import { formatEuro, formatDistance, formatRating } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { giftDetailHref, cardPriceLabel } from '@/lib/giftAmounts';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useWorld } from '@/hooks/useWorld';
import { useChildSessionToken } from '@/hooks/useChildMode';

/**
 * `showGiveButton` — review-doc item 1 ("Store / Own Business Page")
 * premium-redesign follow-up: the client's reference screenshot shows a
 * dedicated red "Give this Gift" button on every card inside the place
 * page's Gifts tab (not just a whole-card link). Defaults to false so
 * Discover's own grid (which reused this same component) is unaffected —
 * one card component, not a second one for the place page.
 */
export function GiftCard({ gift, showGiveButton = false }) {
  const { t, locale } = useLocalization();
  const { href, kids } = useWorld(); // Kids world: the Kids Gift page
  // Kids phase 2: prices stay hidden in child mode (brief P06, low purchase pressure); the row keeps its height so cards line up
  const childToken = useChildSessionToken();
  const hidePrice = kids && !!childToken;
  const rating = formatRating(gift.rating_average, gift.rating_count);
  const distance = formatDistance(gift.distance_m);
  const title = giftTitle(gift, locale);
  const locationName = gift.location?.name;
  const imageUrl = resolveGiftImageUrl(gift);
  // Review-doc item 1 ("Store / Own Business Page") — mock 005 shows a
  // "% OFF" badge + crossed-out original price on gift cards. Only a Value
  // gift can genuinely have value_cents > price_cents (a business selling a
  // €X voucher for less) — an Offer gift's value_cents is always null
  // (giftPayload.js), so there's no real "original price" to compare
  // against for that type; showing a badge there would be fabricated.
  const hasDiscount = gift.type === 'value' && gift.value_cents > gift.price_cents;
  const discountPercent = hasDiscount ? Math.round(((gift.value_cents - gift.price_cents) / gift.value_cents) * 100) : null;
  // Direct user bug fix (live screenshot) — a flexible Value gift's
  // `price_cents` is only ever the lowest tier's pure face value
  // (gifts.flexible_markup_cents is added live for display, never baked
  // in server-side — same convention Gift Detail/the wizard already use);
  // this card's own price badge was showing that bare face value with no
  // "From" framing, while the title text next to it (auto-generated at
  // save time) already correctly said "From €X" — a real, visible mismatch.
  // Direct user decision (2026-09-15) — an expired gift can still appear
  // here (Favorites is a personal record, not a live discovery surface —
  // see likes.service.js:fetchGiftsById's own comment) but must read as
  // un-clickable, covered by an "Expired" badge, while the heart (unlike)
  // stays fully active — a customer must always be able to remove it.
  const isExpired = Boolean(gift.expired || (gift.end_date && new Date(gift.end_date) < new Date()));
  const isSoldOut = Boolean(gift.quantity_limit != null && gift.quantity_sold >= gift.quantity_limit);
  const isInactive = Boolean(gift.status !== undefined && gift.status !== 'published') || gift.location?.active === false;
  const isUnavailable = isExpired || isSoldOut || isInactive || gift.is_available === false;

  const cityName = gift.location?.city?.name;
  const subtitle = [locationName, cityName].filter(Boolean).join(' · ');

  return (
    // Review #38/#49 - one card height per breakpoint: every row below has a reserved height, so optional content (rating,
    // distance, discount, badge, city) never makes a card taller or shorter than its neighbours.
    <Link
      href={href(giftDetailHref(gift))}
      className="group flex h-full flex-col overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        {isVoucherGift(gift) ? (
          <VoucherFill gift={gift} locale={locale} className={isUnavailable ? 'grayscale' : ''} />
        ) : imageUrl ? (
          <Image
            src={imageUrl}
            alt={title}
            fill
            sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className={`object-cover transition-transform duration-300 ${isUnavailable ? 'grayscale' : 'group-hover:scale-105'}`}
            unoptimized
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
            <ImageOff className="size-10" />
          </div>
        )}
        {isUnavailable && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45">
            <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-foreground">
              {isExpired ? t('gift.card.expired', 'Expired') : isSoldOut ? t('gift.card.sold_out', 'Sold Out') : t('gift.card.unavailable', 'Unavailable')}
            </span>
          </div>
        )}
        <FavoriteHeart targetType="gift" targetId={gift.id} className="absolute right-2 top-2" />
      </div>
      <div className="flex flex-1 flex-col p-2.5">
        <p className="h-[18px] truncate text-[13px] font-bold leading-[18px]" title={title}>{title}</p>
        <p className="mt-1 h-4 truncate text-xs leading-4 text-muted-foreground">{subtitle || ' '}</p>
        <p className="mt-1 flex h-4 items-center gap-1 text-xs leading-4 text-muted-foreground">
          {rating && (
            <span className="flex items-center gap-0.5">
              <Star className="size-3 fill-current text-warning" /> {rating}
            </span>
          )}
          {rating && distance && <span>·</span>}
          {distance && <span>{distance}</span>}
          {!rating && !distance && ' '}
        </p>
        <p className="mt-1.5 flex h-6 items-center gap-x-1.5 overflow-hidden whitespace-nowrap">
          {!hidePrice && (
            <span className="text-base font-bold text-foreground">
              {cardPriceLabel(gift, formatEuro)}
            </span>
          )}
          {!hidePrice && hasDiscount && (
            <>
              <span className="text-xs text-muted-foreground line-through">{formatEuro(gift.value_cents)}</span>
              <span className="rounded-full bg-success/15 px-1.5 py-0.5 text-[10px] font-bold text-success">
                {t('gift.card.off_badge', '{percent}% OFF').replace('{percent}', discountPercent)}
              </span>
            </>
          )}
        </p>
        <div className="mt-1 h-5">
          {!isExpired && (
            <span className="inline-block rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium leading-4 text-accent-foreground">
              {gift.type === 'offer' ? t('gift.card.offer_badge', 'Offer') : t('gift.card.value_badge', 'Value')}
            </span>
          )}
        </div>
        {showGiveButton && (
          <span className="mt-auto block w-full rounded-xl bg-primary py-2 text-center text-xs font-bold text-primary-foreground shadow-sm transition-transform group-hover:scale-[1.02]">
            {t('gift.card.give_button', 'Give this Gift')}
          </span>
        )}
      </div>
    </Link>
  );
}
