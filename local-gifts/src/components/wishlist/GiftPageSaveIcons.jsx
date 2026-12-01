'use client';

/**
 * Likes & Wishlist V3 (1 Dec 2026), Gift page: one heart (Like) and one gift box (Wishlist), right-aligned below the photo. Equal size and
 * stroke, inactive = outline in the text colour (black, white in dark mode), active heart = solid LG red, active gift = solid LG red with a
 * white ribbon. No labels, counters, sparkles or backgrounds. The gift box toggles on a direct tap. 44 px tap targets.
 * The Wishlist toggle exists ONLY here (cards keep the heart).
 */
import { Heart } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useFavoriteToggle } from '@/hooks/useFavorites';
import { useGiftWish } from '@/hooks/useWishlist';
import { GiftBoxIcon } from './GiftBoxIcon';

export function GiftPageSaveIcons({ gift, canWish = true, className = '' }) {
  const { t } = useLocalization();
  // The heart keeps the existing save flow: a first tap opens the "who / which occasion" sheet (Review #10, #8 of 1 Dec), which confirms
  // the save itself; a tap on a saved Gift unlikes it at once (asking first when the Gift is the source of a wish).
  const { isFavorited, toggle: toggleLike, isPending: likePending } = useFavoriteToggle('gift', gift.id);
  const { isWished, toggle: toggleWish, pending: wishPending } = useGiftWish(gift);
  // An unavailable Gift cannot be added (it can still be removed when it is on the list).
  const wishDisabled = wishPending || (!isWished && !canWish);
  const btn = 'flex size-11 items-center justify-center rounded-full transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40';

  return (
    <div className={`-mr-2 flex shrink-0 items-center ${className}`} data-testid="gift-save-icons">
      <button
        type="button"
        onClick={() => toggleLike().catch(() => {})}
        disabled={likePending}
        aria-pressed={isFavorited}
        aria-label={isFavorited ? t('wl.like_remove', 'Remove from Favorites') : t('wl.like_add', 'Add to Favorites')}
        className={`${btn} ${isFavorited ? 'text-primary' : 'text-foreground'}`}
        data-testid="gift-like"
      >
        <Heart className={`size-6 ${isFavorited ? 'fill-primary' : ''}`} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={toggleWish}
        disabled={wishDisabled}
        aria-pressed={isWished}
        aria-label={isWished ? t('wl.wish_remove', 'Remove from Wishlist') : t('wl.wish_add', 'Add to Wishlist')}
        className={`${btn} ${isWished ? 'text-primary' : 'text-foreground'}`}
        data-testid="gift-wish"
      >
        <GiftBoxIcon active={isWished} className="size-6" />
      </button>
    </div>
  );
}
