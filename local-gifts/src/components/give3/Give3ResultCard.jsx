'use client';

/**
 * Give 2.0 / GMC R2 - one result Gift card (R2 ch. 20), restyled to the new mocks.
 * Image (+ "Best match" badge ONLY when the API says so, heart, price), business + area, distance, title, rating,
 * "Why it matches" chips (ONLY the match_reasons the API returned) and an action to the existing Gift Details page.
 * One markup, two layouts: below md the price sits beside the title and the meta row carries rating/category/distance;
 * from md the price is a pill on the image and the business row carries the distance. Heights are reserved so every card
 * in a grid is the same size.
 */
import Link from 'next/link';
import Image from 'next/image';
import { Star, ImageOff, Sparkles, Heart, Navigation, ArrowRight, Check, Gift as GiftIcon, UtensilsCrossed, Users, Trees, Accessibility, Building2, Truck, Leaf } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { formatEuro, formatDistance } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { giftDetailHref } from '@/lib/giftAmounts';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { useFavoriteToggle } from '@/hooks/useFavorites';
import { ITEM, SPRING_POP, EASE } from '@/lib/give3Motion';
import { track } from '@/lib/tracking';

const CARD_VARIANTS = { rest: { y: 0 }, hover: { y: -4, transition: { duration: 0.25, ease: EASE } } };
const IMAGE_VARIANTS = { rest: { scale: 1 }, hover: { scale: 1.06, transition: { duration: 0.5, ease: EASE } } };

export function giveResultPrice(gift, t) {
  const isFlexible = gift.type === 'value' && !!gift.is_flexible_value;
  const priceCents = gift.price_cents + (isFlexible ? (gift.flexible_markup_cents ?? 0) : 0);
  // 11 Nov: a multi-amount Gift is matched at the amount that fits the budget (`matched_value_cents`), shown as that exact price and
  // preselected on Gift Detail; an older flexible Gift without a match keeps "From".
  if (isFlexible && gift.matched_value_cents != null) return { priceCents, label: formatEuro(priceCents) };
  return { priceCents, label: isFlexible ? `${t('give3.res.from', 'From')} ${formatEuro(priceCents)}` : formatEuro(priceCents) };
}

export function giveResultTitle(gift, locale) {
  return (locale === 'nl' ? gift.title_nl || gift.title_en : gift.title_en || gift.title_nl) || '';
}

/** Round heart (same favourite hook as the Discover cards, so it works for guests too). */
export function Give3ResultHeart({ giftId, className = '' }) {
  const { isFavorited, toggle, isPending } = useFavoriteToggle('gift', giftId);
  const reduce = useReducedMotion();
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.88 }}
      whileHover={{ scale: 1.08 }}
      aria-label={isFavorited ? 'Remove from favorites' : 'Save to favorites'}
      aria-pressed={isFavorited}
      disabled={isPending}
      data-testid="give3-card-heart"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle().catch(() => {});
      }}
      className={`flex size-9 items-center justify-center rounded-full bg-white/95 shadow-sm before:absolute before:-inset-1 before:content-[''] disabled:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
    >
      <motion.span initial={false} animate={reduce ? undefined : { scale: isFavorited ? [1, 1.4, 1] : 1 }} transition={{ duration: 0.4, ease: 'easeOut' }} className="flex">
        <Heart aria-hidden="true" className={`size-[18px] transition-colors ${isFavorited ? 'fill-primary text-primary' : 'text-foreground'}`} />
      </motion.span>
    </motion.button>
  );
}

// #67 V5: one icon per chip (the chips are the V5 record's own Match 1 / Match 2 selections, in the same order).
const REASON_ICON = { interest: Heart, offer: UtensilsCrossed, cuisine: UtensilsCrossed, diet: Leaf, who: Users, environment: Trees, accessibility: Accessibility, facility: Building2, service: Truck };
const CHIP_ICON = {
  food: UtensilsCrossed, dinner: UtensilsCrossed, italian: UtensilsCrossed, japanese: UtensilsCrossed, indonesian: UtensilsCrossed, surinamese: UtensilsCrossed,
  indian: UtensilsCrossed, turkish: UtensilsCrossed, together: Users, waterfront: Trees, nature: Trees, terrace: Building2, private_room: Building2,
  relax: Heart, massage: Heart, active: Heart, experience: Sparkles, workshop: Sparkles, tangible: GiftIcon, choice: GiftIcon,
};

/**
 * #67 FINAL V5 (client 24 Nov 2026): the badge, "Waarom dit cadeau past" with the exact approved sentence and its one or two chips. Everything
 * comes from the ONE server-selected V5 record (`gift.match` = { badge, rule_id, reasons, sentence }); no record = no block at all.
 * The Gift detail page renders the same block.
 */
export function GiveMatchWhy({ match, locale, t, compact = false }) {
  if (!match?.sentence) return null;
  const pickLabel = (r) => (locale === 'nl' ? r.label_nl || r.label_en : r.label_en || r.label_nl);
  return (
    <div className={`rounded-xl bg-accent/70 ${compact ? 'p-2.5' : 'p-3'}`} data-testid="give3-card-why" data-rule={match.rule_id ?? undefined}>
      <p className="flex items-center gap-1.5 text-[13px] font-bold text-navy">
        <Sparkles className="size-4 text-primary" aria-hidden="true" />{t('give3.why.title', 'Why this gift fits')}
      </p>
      {match.sentence && <p className="mt-0.5 text-[13px] leading-snug text-navy/85" data-testid="give3-why-sentence">{locale === 'nl' ? match.sentence.nl : match.sentence.en}</p>}
      {(match.reasons ?? []).length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-1.5" data-testid="give3-card-reasons">
          {match.reasons.slice(0, 2).map((r) => {
            const Icon = (r.type === 'chip' ? CHIP_ICON[r.key] : REASON_ICON[r.type]) ?? Sparkles;
            return (
              <li key={`${r.type}-${r.key}`} className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-background px-2.5 py-1 text-xs font-semibold text-primary ring-1 ring-primary/20" data-testid="give3-reason-badge" data-type={r.type}>
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />{pickLabel(r)}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** #72 (24 Nov 2026): the occasion results show the same V5 sentence subtly - a small red check and the sentence, no box and no chips. */
export function GiveMatchLine({ match, locale }) {
  if (!match?.sentence) return null;
  return (
    <p className="flex items-start gap-1.5 text-[13px] leading-snug text-navy/80" data-testid="give3-why-line" data-rule={match.rule_id ?? undefined}>
      <Check className="mt-0.5 size-3.5 shrink-0 text-primary" strokeWidth={3} aria-hidden="true" />
      <span>{locale === 'nl' ? match.sentence.nl : match.sentence.en}</span>
    </p>
  );
}

/** #67: exactly one badge at the top-left of the image: "Perfect match" (2+ strong verified reasons) or "Found for you". */
export function GiveMatchBadge({ match, t, reduce, small = false }) {
  const perfect = match?.badge === 'perfect';
  return (
    <motion.span
      data-testid="give3-match-badge"
      data-badge={perfect ? 'perfect' : 'found'}
      initial={reduce ? false : { scale: 0.5, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={reduce ? { duration: 0 } : { scale: { ...SPRING_POP, delay: 0.25 }, opacity: { duration: 0.2, delay: 0.25 } }}
      className={`absolute z-10 inline-flex items-center gap-1 rounded-full font-bold shadow ${small ? 'pointer-events-none left-2 top-2 max-w-[calc(100%-3rem)] rounded-xl px-2 py-0.5 text-[11px] leading-[1.2]' : 'left-3 top-3 px-3 py-1 text-xs'} ${perfect ? 'bg-primary text-primary-foreground ring-2 ring-white' : 'bg-white text-navy'}`}
    >
      {perfect ? <Heart className="size-3.5 shrink-0 fill-current" aria-hidden="true" /> : <GiftIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
      <span className={small ? '' : 'truncate'}>{perfect ? t('give3.why.perfect', 'Perfect match') : t('give3.why.found', 'Found for you')}</span>
    </motion.span>
  );
}

export function Give3ResultCard({ gift, best = false, categoryLabel, testId = 'give3-card', reserveReasons = true, subtleWhy = false }) {
  const { t, locale } = useLocalization();
  const reduce = useReducedMotion();
  const title = giveResultTitle(gift, locale);
  const { priceCents, label: priceLabel } = giveResultPrice(gift, t);
  const imageUrl = resolveGiftImageUrl(gift);
  const hasRating = gift.rating_average != null && gift.rating_count > 0;
  const distance = formatDistance(gift.distance_m);
  const business = gift.business?.name;
  const area = gift.business?.city?.name;
  const place = [business, area].filter(Boolean).join(' · ');
  const match = gift.match ?? null;
  const headingId = `give3-card-${gift.gift_id}-${testId}`;
  const reviews = hasRating ? t('give3.res2.reviews', '{count} reviews').replace('{count}', gift.rating_count) : '';

  return (
    <motion.article
      aria-labelledby={headingId}
      data-testid={testId}
      data-gift-id={gift.gift_id}
      data-price-cents={priceCents}
      variants={CARD_VARIANTS}
      initial="rest"
      whileHover="hover"
      whileTap={{ scale: 0.985 }}
      className="flex h-full flex-col overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/5 transition-shadow duration-300 hover:shadow-lg"
    >
      <div className="relative aspect-2/1 w-full overflow-hidden bg-muted md:aspect-2/1">
        <motion.div variants={IMAGE_VARIANTS} className="absolute inset-0">
          {isVoucherGift(gift) ? (
            <VoucherFill gift={gift} />
          ) : imageUrl ? (
            <Image src={imageUrl} alt="" fill sizes="(min-width: 1536px) 340px, (min-width: 1024px) 400px, 100vw" className="object-cover" unoptimized />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
              <ImageOff className="size-10" aria-hidden="true" />
            </div>
          )}
        </motion.div>
        <GiveMatchBadge match={match} t={t} reduce={reduce} />
        <Give3ResultHeart giftId={gift.gift_id} className="absolute right-3 top-3 z-10" />
        <p data-testid="give3-card-price-pill" className="absolute bottom-2 right-2 z-10 hidden rounded-full bg-white px-2.5 py-1 text-[13px] font-extrabold text-navy shadow md:block">{priceLabel}</p>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-4 pb-4 pt-3.5 md:px-3 md:pb-3 md:pt-3">
        <div className="order-1 flex items-start justify-between gap-3 md:order-2 md:min-h-10">
          <h3 id={headingId} className="min-w-0 line-clamp-2 text-[17px] font-bold leading-6 text-navy md:text-[15px] md:leading-5">{title}</h3>
          <p className="shrink-0 text-lg font-extrabold leading-6 text-navy md:hidden" data-testid="give3-card-price">{priceLabel}</p>
        </div>
        <div className="order-2 flex min-h-5 items-center justify-between gap-3 text-sm text-muted-foreground md:order-1">
          <span className="min-w-0 truncate" title={place}>{place}</span>
          {distance && (
            <span className="hidden shrink-0 items-center gap-1 font-medium text-success md:flex" data-testid="give3-card-distance">
              <Navigation className="size-3.5" aria-hidden="true" />{distance}
            </span>
          )}
        </div>
        <div className="order-3 flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
          {hasRating && (
            <span className="flex items-center gap-1" data-testid="give3-card-rating">
              <Star className="size-4 fill-current text-warning" aria-hidden="true" />
              <span className="font-bold text-navy">{gift.rating_average.toFixed(1)}</span>
              <span className="md:hidden">({gift.rating_count})</span>
              <span className="hidden md:inline">({reviews})</span>
            </span>
          )}
          {categoryLabel && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground md:hidden">{categoryLabel}</span>}
          {distance && (
            <span className="flex items-center gap-1 font-medium text-success md:hidden">
              <Navigation className="size-3.5" aria-hidden="true" />{distance}
            </span>
          )}
        </div>
        {subtleWhy ? (
          <div className={`order-4 ${reserveReasons ? 'md:min-h-10' : ''}`}><GiveMatchLine match={match} locale={locale} /></div>
        ) : (
          <div className={`order-4 mt-1 ${reserveReasons ? 'md:min-h-[112px]' : ''}`}>
            <GiveMatchWhy match={match} locale={locale} t={t} compact />
          </div>
        )}
        <Link
          href={giftDetailHref({ ...gift, id: gift.gift_id })}
          aria-label={`${t('give3.res.view', 'View gift')}: ${title}`}
          data-testid="give3-card-link"
          onClick={() => { useGive3Store.getState().setSelectedGift(gift.gift_id, match); track('give_result_clicked', { gift_id: gift.gift_id, best, list: 'top' }); }}
          className="order-5 mt-auto flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-4 text-[15px] font-bold md:min-h-10 md:text-sm text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          {t('give3.res.view', 'View gift')}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </motion.article>
  );
}
