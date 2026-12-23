'use client';

/**
 * TASK 23 — the Place card, matching mock 001B's layout: image + heart
 * overlay, name, category, rating + distance, open/closes status.
 *
 * Real, disclosed gap (not silently worked around): mock 001B shows an
 * "Open · Closes 22:00" line, but `GET /api/lg/places`'s current field
 * list (`services/lg.public.service.js:PLACE_FIELDS`) doesn't select
 * `locations.opening_hours` — a real column (confirmed:
 * `db/migrations/003_locations_deals.sql`), just not currently returned by
 * this endpoint. Adding it was NOT done here — this task's pre-approved
 * backend scope was narrowly the lat/lng distance fix on the two DETAIL
 * endpoints, not a general "add any missing field" license, and extending
 * it silently would be exactly the kind of scope creep this project's
 * working style asks to avoid. Logged to docs/KNOWN_ISSUES.md instead.
 * This card simply omits the open/closed line when the field is absent —
 * no fake/undefined text.
 */
import Link from 'next/link';
import Image from 'next/image';
import { Star, ImageOff, ChevronRight } from 'lucide-react';
import { FavoriteHeart } from './FavoriteHeart';
import { formatDistance, formatRating } from '@/lib/formatCustomer';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useWorld } from '@/hooks/useWorld';

export function PlaceCard({ place }) {
  const { t } = useLocalization();
  const { href } = useWorld(); // Kids world: the Kids Store page
  const rating = formatRating(place.rating_average, place.rating_count);
  const distance = formatDistance(place.distance_m);
  const cityName = place.city?.name;
  const locationLine = [cityName, distance].filter(Boolean).join(' · ');

  // UXUI pack (Consumer UX Handoff, 6 Oct 2026, Discover Places mock) —
  // 4:3 image + heart, name, rating, "City · distance", the category as a
  // tinted tag, and a red "About this place >" link row. The whole card is
  // already the link, so that row is visual affordance, not a second target.
  return (
    <Link
      href={href(`/place/${place.id}`)}
      className="group block overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        {place.images?.[0] ? (
          <Image
            src={place.images[0]}
            alt={place.name}
            fill
            sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            unoptimized
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
            <ImageOff className="size-10" />
          </div>
        )}
        <FavoriteHeart targetType="location" targetId={place.id} className="absolute right-2 top-2" />
      </div>
      <div className="space-y-1 p-2.5">
        <p className="truncate text-[13px] font-bold leading-tight">{place.name}</p>
        {rating && (
          <p className="flex items-center gap-0.5 text-xs text-muted-foreground">
            <Star className="size-3 fill-current text-warning" /> {rating}
          </p>
        )}
        {locationLine && <p className="truncate text-xs text-muted-foreground">{locationLine}</p>}
        {place.category && (
          <span className="mt-0.5 inline-block max-w-full truncate rounded-md bg-muted px-2 py-0.5 text-[11px] text-foreground">{place.category}</span>
        )}
        <p className="flex items-center gap-0.5 pt-1 text-xs font-semibold text-primary">
          {t('discover.about_place', 'About this place')} <ChevronRight className="size-3.5" aria-hidden="true" />
        </p>
        {/* opening_hours not yet returned by this endpoint — see this file's own header comment */}
      </div>
    </Link>
  );
}
