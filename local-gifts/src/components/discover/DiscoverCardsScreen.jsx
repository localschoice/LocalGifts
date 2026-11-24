'use client';

/**
 * Discover — LG Card tab. Direct user request: the LocalGifts Card
 * (`/cards`) was only reachable via a single promo tile seeded inside the
 * Gifts grid (LgCardPromoTile.jsx) — easy to scroll past, "hard to reach."
 * This is a real third Discover mode, alongside Gifts/Places, same
 * `/discover`/`/discover/places` pattern (its own routed URL, not a
 * client-only tab-switch) — not merged into DiscoverShell.jsx itself: that
 * component's search/filter/infinite-scroll machinery is all built around
 * exactly two paginated, searchable result types (Gifts/Places); a card is
 * neither — just 4 fixed, admin-managed denominations
 * (`lg_card_denominations`, the same ones CardBuyScreen.jsx's own picker
 * already shows) — so this is a separate, much simpler screen reusing the
 * same header chrome (hero card + 3-way tab pill) rather than forcing a
 * third mode through logic that doesn't fit it.
 *
 * Each denomination card links straight to `/cards?value=<cents>` —
 * CardBuyScreen.jsx reads that query param and pre-selects the matching
 * denomination once the real list has loaded (never trusts the raw value
 * alone — see that component's own comment).
 */
import Link from 'next/link';
import { CreditCard, Sparkles } from 'lucide-react';
import { DiscoverTabs } from './DiscoverTabs';
import { motion } from 'motion/react';
import { useCardDenominationsQuery } from '@/hooks/useLgCard';
import { Skeleton } from '@/components/ui/skeleton';
import { formatEuro } from '@/lib/formatCustomer';
import { useLocalization } from '@/providers/LocalizationProvider';

export function DiscoverCardsScreen() {
  const { t } = useLocalization();
  const { data: denominations, isLoading } = useCardDenominationsQuery();

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 pt-1 pb-24 lg:px-4 lg:pt-6">
      {/* Same title + underline tabs as Gifts/Places (DiscoverShell.jsx) —
          UXUI pack Discover mock. The LG Card intro copy follows as plain
          text instead of the old tinted hero card. */}
      <h1 className="px-4 text-[28px] font-extrabold leading-tight text-navy">{t('discover.title', 'Discover')}</h1>
      <DiscoverTabs active="cards" />

      <div className="px-4">
        <h2 className="text-base font-bold">
          {t('discover.cards.hero_title', 'A gift card for any LocalGifts business')}
        </h2>
        <p className="mt-0.5 text-sm text-neutral-600">
          {t('discover.cards.hero_subtitle', 'Choose a value, give it to anyone — they pick where to spend it.')}
        </p>
      </div>

      {/* Denomination grid — the same 4 admin-managed values
          (lg_card_denominations) CardBuyScreen.jsx's own picker shows, just
          as full standalone cards here since there's nothing else to
          browse/filter in this mode. */}
      <div className="px-4">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="aspect-4/3 rounded-2xl" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(denominations ?? []).map((d, i) => (
              <motion.div
                key={d.value_cents}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: 'easeOut', delay: i * 0.04 }}
              >
                <Link
                  href={`/cards?value=${d.value_cents}`}
                  className="group relative flex aspect-4/3 flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#1E110D] via-[#2F1518] to-[#C91A2B] p-4 text-white shadow-sm ring-1 ring-black/5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
                >
                  <div className="pointer-events-none absolute -right-8 -top-8 size-24 rounded-full bg-white/[0.08] blur-xl" />
                  <div className="relative flex items-center justify-between">
                    <CreditCard className="size-5 text-white/90" aria-hidden="true" />
                    {d.price_cents !== d.value_cents && (
                      <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-xs">
                        {t('cards.buy.pay', 'Pay')} {formatEuro(d.price_cents)}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <p className="text-2xl font-extrabold tracking-tight">{formatEuro(d.value_cents)}</p>
                    <p className="mt-0.5 text-xs font-medium text-white/70">{t('discover.cards.gift_card', 'Gift Card')}</p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      <div className="mx-4 flex items-center gap-2 rounded-2xl bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>{t('discover.cards.footnote', 'Usable at any participating LocalGifts business.')}</span>
      </div>
    </div>
  );
}
