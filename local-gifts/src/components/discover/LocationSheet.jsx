'use client';

/**
 * discover.location — rendered from @modal/(.)discover/location/page.js (intercepted, on top of the current page) and
 * discover/location/page.js (hard load). Brief 1 Dec 2026 (#2): every entry point opens the same Location & distance selector
 * (components/location/LocationSelector.jsx), which applies one central location + distance (lib/appliedLocation.js).
 */
import { LocationSelector } from '@/components/location/LocationSelector';

export function LocationSheet({ standalone = false } = {}) {
  return <LocationSelector standalone={standalone} fallbackHref="/discover" />;
}
