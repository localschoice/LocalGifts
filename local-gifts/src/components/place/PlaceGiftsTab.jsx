'use client';

/**
 * Place Detail — Gifts tab. Premium redesign (review-doc item 1, client
 * reference screenshot 01). Same data/filtering this page already had
 * (gift-type chips, GiftCard grid) — just restyled into its own tab with a
 * heading + description, matching the reference's "Give the gift of X" copy
 * pattern, reusing the real location description rather than inventing
 * per-business marketing copy.
 *
 * UXUI pack visual pass (Place mock "Gifts"): on phone each gift is a plain
 * list row — thumbnail, title, Offer/Value line, price, chevron — instead of
 * a card grid; desktop keeps the richer GiftCard grid (with its "Give this
 * Gift" button), which has room for it. The Offer/Value filter chips only
 * appear when the place actually sells both kinds.
 */
import { giftTitle } from '@/lib/giftTitle';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'motion/react';
import { ChevronRight, ImageOff } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiftCard } from '@/components/discover/GiftCard';
import { giftDetailHref, cardPriceLabel } from '@/lib/giftAmounts';
import { formatEuro } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { GIFT_FILTERS } from './placeConstants';
import { useWorld } from '@/hooks/useWorld';

// motion.dev — same shared fadeUp/staggerContainer shape GiveResultsScreen.jsx
// already established for result grids, reused here rather than invented.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
};

function GiftListRow({ gift, t }) {
  const { locale } = useLocalization();
  const { href } = useWorld(); // Kids world: the Kids Gift page
  const title = giftTitle(gift, locale);
  const imageUrl = resolveGiftImageUrl(gift);
  // Same flexible-Value convention GiftCard.jsx uses (price_cents is the bare
  // lowest-tier face value; the markup is added live for display).
  return (
    <Link href={href(giftDetailHref(gift))} className="flex items-center gap-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <span className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
        {isVoucherGift(gift) ? (
          <VoucherFill gift={gift} businessName={gift.location?.name} />
        ) : imageUrl ? (
          <Image src={imageUrl} alt="" fill sizes="64px" className="object-cover" unoptimized />
        ) : (
          <span className="flex size-full items-center justify-center text-muted-foreground/40"><ImageOff className="size-5" /></span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold text-navy">{title}</span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {gift.type === 'offer' ? t('gift.card.offer_badge', 'Offer') : t('gift.card.value_badge', 'Value')}
        </span>
      </span>
      <span className="shrink-0 text-base font-bold text-navy">
        {cardPriceLabel(gift, formatEuro)}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

export function PlaceGiftsTab({ place, giftFilter, setGiftFilter, filteredGifts }) {
  const { t } = useLocalization();
  const description = place.description_en || place.description_nl;
  const hasBothTypes = new Set((place.gifts ?? []).map((g) => g.type)).size > 1;

  return (
    <div className="space-y-4 lg:space-y-5">
      <div className="hidden space-y-1.5 lg:block">
        <h2 className="text-lg font-bold text-navy">{t('place.gifts.heading', 'Give the gift of {name}').replace('{name}', place.name)}</h2>
        {description && <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>

      {hasBothTypes && (
        <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {GIFT_FILTERS.map((f) => {
            const count = f.value === 'all' ? place.gifts.length : place.gifts.filter((g) => g.type === f.value).length;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setGiftFilter(f.value)}
                className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${
                  giftFilter === f.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                {t(f.labelKey, f.label)} ({count})
              </button>
            );
          })}
        </div>
      )}

      {filteredGifts?.length ? (
        <>
          <ul className="divide-y divide-border lg:hidden">
            {filteredGifts.map((gift) => (
              <li key={gift.id}>
                <GiftListRow gift={gift} t={t} />
              </li>
            ))}
          </ul>
          <motion.div
            key={giftFilter}
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="hidden lg:grid lg:grid-cols-3 lg:gap-6"
          >
            {filteredGifts.map((gift) => (
              <motion.div key={gift.id} variants={fadeUp}>
                <GiftCard gift={{ ...gift, location: { name: place.name } }} showGiveButton />
              </motion.div>
            ))}
          </motion.div>
        </>
      ) : (
        <div className="flex items-center justify-center rounded-2xl border-2 border-dashed border-border/60 bg-muted/20 py-12 text-sm font-medium text-muted-foreground">
          {place.gifts?.length ? t('place.gifts.empty_filtered', 'No gifts match this filter.') : t('place.gifts.empty', 'No gifts available right now.')}
        </div>
      )}
    </div>
  );
}
