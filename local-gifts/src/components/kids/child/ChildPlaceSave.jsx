'use client';

/**
 * LocalGifts for Kids phase 2 - P07: the Store page's existing heart in child mode saves the place to the child's own places
 * ("Bewaar dit plekje" / "Mijn favoriete plekje"), idempotent, with Undo. Only Kids-eligible places can be saved (the server checks).
 */
import { Heart } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildPlaces, useChildListToggle } from '@/hooks/useKidsChild';

export function ChildPlaceSave({ place, className = '' }) {
  const { t } = useLocalization();
  const places = useChildPlaces();
  const { run, pendingIds } = useChildListToggle('places');
  const saved = (places.data ?? []).some((p) => p.id === place.id);
  const label = saved ? t('kids.store.saved', 'One of my favourite places') : t('kids.store.favorite', 'Save this place');
  return (
    <button
      type="button"
      onClick={() => run(place.id, !saved, { item: { ...place, available: true }, addedText: t('kidsc.places.saved_toast', 'Place saved!'), removedText: t('kids.places.removed', 'Place removed.') })}
      disabled={pendingIds.has(place.id) || places.isLoading}
      aria-pressed={saved}
      aria-label={label}
      title={label}
      data-testid="place-favorite"
      data-child-mode=""
      className={`${className} ${saved ? 'text-primary' : ''}`}
    >
      <Heart className={`size-5 ${saved ? 'fill-primary' : ''}`} aria-hidden="true" />
    </button>
  );
}
