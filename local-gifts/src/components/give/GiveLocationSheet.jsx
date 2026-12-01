'use client';

/**
 * give.location — rendered from @modal/(.)give/location/page.js and give/location/page.js. Brief 1 Dec 2026 (#2): Give opens the same
 * Location & distance selector as the header and Discover; applying it updates the one central location (lib/appliedLocation.js),
 * which Give's results read from giveStore.
 */
import { LocationSelector } from '@/components/location/LocationSelector';

export function GiveLocationSheet({ standalone = false } = {}) {
  return <LocationSelector standalone={standalone} fallbackHref="/give" />;
}
