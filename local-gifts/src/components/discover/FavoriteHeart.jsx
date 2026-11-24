'use client';

import { Heart } from 'lucide-react';
import { useFavoriteToggle } from '@/hooks/useFavorites';

/** The on-card heart toggle — Parts B/C/H all use this one component. */
export function FavoriteHeart({ targetType, targetId, className = '' }) {
  const { isFavorited, toggle, isPending } = useFavoriteToggle(targetType, targetId);

  return (
    <button
      type="button"
      aria-label={isFavorited ? 'Remove from favorites' : 'Save to favorites'}
      aria-pressed={isFavorited}
      disabled={isPending}
      onClick={(e) => {
        e.preventDefault(); // cards are wrapped in <Link> — don't navigate when tapping the heart
        e.stopPropagation();
        toggle().catch(() => {});
      }}
      className={`flex size-8 items-center justify-center rounded-full bg-white/90 shadow-sm transition-all duration-150 active:scale-90 hover:scale-105 disabled:opacity-75 ${className}`}
    >
      <Heart className={`size-4 transition-colors ${isFavorited ? 'fill-primary text-primary' : 'text-foreground'}`} />
    </button>
  );
}

