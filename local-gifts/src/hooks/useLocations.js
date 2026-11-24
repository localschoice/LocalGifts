'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { businessApi } from '@/services/api';
import { useLocationStore } from '@/stores/locationStore';

/**
 * `enabled` defaults to true (every pre-existing caller lives inside
 * `(protected)`, always has a real session). Callers OUTSIDE that guard —
 * `useRedeemAuth()` for the Redeem area's own alternative-auth resolution
 * — MUST pass `enabled: !!session` explicitly: a real bug, found and
 * fixed here, otherwise made this fire unconditionally even with no
 * session at all. `GET /api/business/locations` then 401s, and `api.ts`'s
 * response interceptor hard-redirects the WHOLE browser to `/business/sign-in` on
 * ANY 401 anywhere in the app (its real, correct job for an
 * expired-mid-use session) — which silently defeated the entire point of
 * `/business/redeem` living outside `(protected)`/AuthGuard: a PIN-only or
 * logged-out visitor could never even reach the PIN-entry screen, bounced
 * to `/business/sign-in` before it rendered. Confirmed live: reproducible on any
 * browser that has ever had a full session before (a `locationStore`
 * value from TASK 11 already sitting in localStorage was enough to prove
 * the request fired) — not a "some code path" theoretical, a real,
 * always-hit dead end for the exact scenario TASK 14 was built to enable.
 */
export function useLocationsQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['business', 'locations'],
    queryFn: () => businessApi.listLocations().then((res) => res.data),
    enabled,
  });
}

/**
 * Resolves which location this app is currently operating on.
 *
 * Design feedback revision: the original version blocked on a one-time
 * "choose a location" screen with no way to switch afterwards. Now it
 * auto-selects a sensible default (the first location — also correct for
 * the common single-location case) as soon as the list loads, and
 * `src/components/shared/LocationSwitcher.jsx` (shown persistently in the
 * shell's top bar whenever a partner has more than one location) lets the
 * merchant switch context at any time, from anywhere in the app — not
 * just once at login. Still persisted via `useLocationStore`
 * (localStorage), so a chosen location survives a reload/new session.
 *
 * @param {{ enabled?: boolean }} [opts] - see useLocationsQuery's own doc
 *   comment — pass `enabled: false` (or `!!session`) for any caller that
 *   might render with no active session, e.g. src/hooks/useRedeemAuth.js.
 * @returns {{ locations: object[], locationId: string|null, currentLocation: object|null, isLoading: boolean, error: any }}
 */
export function useCurrentLocation({ enabled = true } = {}) {
  const { data: locations, isLoading, error } = useLocationsQuery({ enabled });
  const { locationId, setLocationId } = useLocationStore();

  useEffect(() => {
    if (!enabled) return;
    if (!locations || !locations.length) return;
    // Stored id may belong to a partner that no longer has that location
    // (or none was ever chosen) — fall back to the first one.
    if (!locationId || !locations.some((l) => l.id === locationId)) {
      setLocationId(locations[0].id);
    }
  }, [enabled, locations, locationId, setLocationId]);

  const currentLocation = (locations ?? []).find((l) => l.id === locationId) ?? null;

  return { locations: locations ?? [], locationId, currentLocation, isLoading, error };
}
