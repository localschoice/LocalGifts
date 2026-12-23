'use client';

/**
 * Store Page Gift carousel + "Geef een lokaal cadeau" banner (ONE MASTER 13 Nov 2026 §08 / V3). Shown below the four tabs whenever the
 * business has live purchasable Gifts (not on the Cadeaus tab itself, which lists them all). Cards use the real published Gift: a
 * multi-amount Value Gift shows the universal business voucher and its actual amount range, an Offer its real selling price.
 * "Alles bekijken" opens the Cadeaus tab. No Gifts = nothing rendered (no invented Gift, no dead banner).
 */
import Link from 'next/link';
import Image from 'next/image';
import { ChevronRight, Gift as GiftIcon, ImageOff } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { giftDetailHref, cardPriceLabel } from '@/lib/giftAmounts';
import { formatEuro } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { useWorld } from '@/hooks/useWorld';

export function PlaceGiftCarousel({ place, onSeeAll }) {
  const { t, locale } = useLocalization();
  const { href } = useWorld(); // Kids world: the Kids Gift page
  const gifts = place.gifts ?? [];
  if (!gifts.length) return null;
  const title = (g) => (locale === 'nl' ? (g.title_nl || g.title_en) : (g.title_en || g.title_nl));

  return (
    <section className="space-y-3" data-testid="place-gift-carousel">
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 text-base font-extrabold text-navy lg:text-lg">{t('place.overview.featured', 'Gifts from {name}').replace('{name}', place.name)}</h2>
        <button type="button" onClick={onSeeAll} className="flex shrink-0 items-center gap-0.5 text-sm font-bold text-primary" data-testid="place-see-all">
          {t('place.overview.see_all', 'See all')} <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:px-0 [&::-webkit-scrollbar]:hidden" role="list">
        {gifts.map((gift) => {
          const g = { ...gift, location: { name: place.name } };
          const imageUrl = resolveGiftImageUrl(g);
          return (
            <Link
              key={gift.id}
              role="listitem"
              href={href(giftDetailHref(g))}
              className="block w-[31%] min-w-[108px] max-w-[200px] shrink-0 snap-start overflow-hidden rounded-xl border border-border bg-card shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              data-testid="place-carousel-card"
            >
              <span className="relative block aspect-[16/10] overflow-hidden bg-muted">
                {isVoucherGift(g) ? (
                  <VoucherFill gift={g} businessName={place.name} />
                ) : imageUrl ? (
                  <Image src={imageUrl} alt="" fill sizes="200px" className="object-cover" unoptimized />
                ) : (
                  <span className="flex size-full items-center justify-center text-muted-foreground/40"><ImageOff className="size-5" /></span>
                )}
              </span>
              <span className="block space-y-0.5 p-2">
                <span className="block truncate text-[12px] font-bold text-navy lg:text-sm">{title(gift)}</span>
                <span className="flex items-center justify-between gap-0.5 text-[12px] font-semibold text-navy lg:text-[13px]">
                  <span className="truncate">{cardPriceLabel(gift, formatEuro)}</span>
                  <ChevronRight className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                </span>
              </span>
            </Link>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onSeeAll}
        className="relative flex w-full items-center gap-3 overflow-hidden rounded-2xl bg-accent px-3.5 py-3 text-left transition-colors hover:bg-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="place-give-banner"
      >
        <GiftIcon className="size-6 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1 pr-16 text-center">
          <span className="block text-sm font-extrabold text-navy">{t('place.overview.give_title', 'Give a local gift')}</span>
          <span className="block text-xs text-navy/80">{t('place.carousel.give_text', 'Credit or a special experience at {name}.').replace('{name}', place.name)}</span>
        </span>
        <Image src="/ribbon.png" alt="" width={110} height={90} className="pointer-events-none absolute -right-3 top-1/2 h-auto w-24 -translate-y-1/2 select-none" aria-hidden="true" />
      </button>
    </section>
  );
}
