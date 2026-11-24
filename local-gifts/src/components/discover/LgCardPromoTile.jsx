'use client';

/**
 * Review-doc item 6 ("LG Card") — direct user request: guests don't have
 * Profile access (no "My Gifts"/account menu to put an entry in), so this
 * is a promo tile seeded into the Discover grid itself, same visual shape
 * as GiftCard.jsx (aspect-square image area + content block) so it sits
 * naturally among real Gift results rather than looking like a banner ad.
 */
import Link from 'next/link';
import { CreditCard } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

export function LgCardPromoTile() {
  const { t } = useLocalization();

  return (
    <Link
      href="/cards"
      className="group block overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden bg-gradient-to-br from-primary to-primary/70">
        <CreditCard className="size-12 text-primary-foreground/90 transition-transform duration-300 group-hover:scale-105" aria-hidden="true" />
        <span className="absolute left-2 top-2 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-primary shadow-sm">
          {t('discover.lgCardPromo.badge', 'New')}
        </span>
      </div>
      <div className="space-y-1 p-3">
        {/* Same 4-row rhythm as GiftCard.jsx (title / location / rating·
            distance / price) so this tile matches its siblings' height in
            the grid instead of rendering visibly shorter. */}
        <p className="truncate text-sm font-semibold">{t('discover.lgCardPromo.title', 'LocalGifts Card')}</p>
        <p className="truncate text-xs text-muted-foreground">{t('discover.lgCardPromo.subtitle', 'A gift card for LocalGifts')}</p>
        <p className="truncate text-xs text-muted-foreground">{t('discover.lgCardPromo.meta', 'Usable at any business')}</p>
        <p className="pt-0.5 text-base font-bold text-primary">{t('discover.lgCardPromo.cta', 'Buy a card →')}</p>
      </div>
    </Link>
  );
}
