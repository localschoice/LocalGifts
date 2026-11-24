'use client';

/**
 * Review #10 - after saving a Gift for someone / an occasion, the Gift page
 * says so ("Saved for Noa · Birthday") with a Change link, as in the mock.
 */
import { Heart } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useFavoritesQuery } from '@/hooks/useFavorites';
import { useGiveTaxonomy } from '@/hooks/useGive';
import { useGuestFavoritesStore } from '@/stores/guestFavoritesStore';
import { useFavoriteSheetStore } from '@/stores/favoriteSheetStore';

export function SavedForBanner({ giftId, className = '' }) {
  const { session } = useCustomerAuth();
  const { t, locale } = useLocalization();
  const { data: favs } = useFavoritesQuery('gift');
  const { data: taxonomy } = useGiveTaxonomy();
  const guestItem = useGuestFavoritesStore((s) => s.items.find((i) => i.target_type === 'gift' && i.target_id === giftId));
  const open = useFavoriteSheetStore((s) => s.open);

  const saved = session ? (favs?.items ?? []).find((i) => i.entity_id === giftId) : guestItem;
  const person = saved?.person_name;
  const occasionKey = saved?.occasion_key;
  if (!saved || (!person && !occasionKey)) return null;

  const o = (taxonomy?.occasions ?? []).find((x) => x.system_key === occasionKey);
  const occasion = occasionKey ? t(`give.taxonomy.occasion.${occasionKey}`, o ? (locale === 'nl' ? o.label_nl || o.label_en : o.label_en) : occasionKey) : null;

  return (
    <div data-testid="saved-for-banner" className={`flex items-center gap-2 rounded-xl bg-background px-3 py-2.5 text-sm shadow-sm ring-1 ring-border ${className}`}>
      <Heart className="size-4 shrink-0 fill-primary text-primary" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">
        {t('favorites.savedFor', 'Saved for')} <b>{[person, occasion].filter(Boolean).join(' · ')}</b>
      </span>
      <button type="button" className="shrink-0 font-semibold text-primary" onClick={() => open({ type: 'gift', id: giftId, mode: 'edit', person_name: person ?? '', occasion_key: occasionKey ?? '' })}>
        {t('favorites.change', 'Change')}
      </button>
    </div>
  );
}
