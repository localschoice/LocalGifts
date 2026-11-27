'use client';

import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { useLocationStore } from '@/stores/locationStore';
import { Logo } from './Logo';

/**
 * Persistent location switcher, shown in the shell's top bar whenever a
 * partner owns more than one location (design feedback: the original
 * one-time picker had no way to switch afterwards). Switching updates
 * `locationStore` — every page reading `useCurrentLocation()` re-fetches
 * for the new location immediately, since React Query's cache key already
 * includes `locationId`.
 *
 * `showLogo` (design feedback): the 4 tab-root screens used to stack this
 * row directly on top of a separate `TopLogoBar` brand strip — two rows
 * for what reads as one header. Callers on those root screens (see
 * ShellLayout/RedeemLayout) pass `showLogo` so the brand mark and the
 * location control share a single compact row instead; sub-screens keep
 * the plain location-only row (or nothing, for a single-location business).
 *
 * `logoHref`: the logo is a link to Business Home on every business screen (client 20 Nov 2026: "business logo -> Business
 * Home"; it used to be a plain mark here and Discover on the Redeem area). Defaults to `/business/home`.
 */
export function LocationSwitcher({ locations, showLogo = false, logoHref = '/business/home' }) {
  const { locationId, setLocationId } = useLocationStore();
  const hasMultiple = locations.length > 1;

  // Nothing to show at all: a single-location business on a sub-screen
  // that also isn't rendering the logo here.
  if (!showLogo && !hasMultiple) return null;

  return (
    // sticky, not just top-of-flow — stays pinned while the page content
    // below it scrolls. bg-background (opaque), not the old bg-muted/40,
    // so scrolled content doesn't show through the bar while it's pinned.
    <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-background px-4 py-1.5">
      {showLogo && (logoHref ? (
        <Link href={logoHref} aria-label="LocalGifts Business, Home" data-testid="business-logo-link">
          <Logo variant="business" size="header" />
        </Link>
      ) : (
        <Logo variant="business" size="header" />
      ))}
      {hasMultiple ? (
        <Select value={locationId ?? undefined} onValueChange={setLocationId}>
          <SelectTrigger className="ml-auto h-7 w-fit border-none bg-transparent px-1 text-xs font-semibold text-navy shadow-none focus-visible:ring-0">
            {/* SelectTrigger's own base class is `justify-between` — with the
                pin icon and the value as two separate direct children, that
                spread them far apart. Wrapping them in one flex span makes
                them a single flex item (pin sits right next to the name),
                while justify-between still pushes the chevron to the far
                right as intended. */}
            <span className="flex min-w-0 items-center gap-1">
              <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
              {/* Base UI's <Select.Value> shows the raw `value` (the id) unless
                  told how to resolve a label — it does NOT read the matching
                  SelectItem's children automatically. Resolve it here from the
                  same `locations` list rather than a duplicated lookup. */}
              <SelectValue placeholder="Choose a location">
                {(id) => locations.find((l) => l.id === id)?.name ?? 'Choose a location'}
              </SelectValue>
            </span>
          </SelectTrigger>
          <SelectContent>
            {locations.map((loc) => (
              <SelectItem key={loc.id} value={loc.id}>
                {loc.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        showLogo &&
        locations[0] && (
          <span className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-navy">
            <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
            {locations[0].name}
          </span>
        )
      )}
    </div>
  );
}
