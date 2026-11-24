'use client';

/**
 * TASK 7 — the real `navigator.geolocation.getCurrentPosition` call +
 * three-way error classification, extracted as a standalone, reusable hook.
 *
 * Ported from `src/components/discover/LocationSheet.jsx`'s own inline
 * `useMyCurrentLocation()` — same `isSecureContext` guard, same independent
 * "stuck" timer (some browsers/embedded webviews never invoke EITHER
 * geolocation callback at all when silently blocked, so the native
 * `timeout` option alone isn't enough — see that file's own comment for
 * the full story), same real 3-way `error.code` classification
 * (PERMISSION_DENIED/TIMEOUT/POSITION_UNAVAILABLE), each with its own
 * accurate message — never collapsed back to one generic "denied" message
 * regardless of cause (that was a real, since-fixed bug in the Discover
 * version, per its own comment).
 *
 * Design call (documented, not silent): extracted to a shared hook rather
 * than duplicated with a comment pointing back to `LocationSheet.jsx`,
 * since Give needed the identical logic verbatim and a second near-copy
 * would drift over time. `LocationSheet.jsx` itself is deliberately NOT
 * refactored to consume this hook in this task — it's a already-shipped,
 * tested, working component, and swapping its internals for a shared
 * abstraction carries real regression risk for zero behavioral gain (its
 * own logic is correct and complete already). New callers (this hook) get
 * the shared version; existing, working callers are left alone.
 *
 * Callers own their own UI/state for what happens on success/failure —
 * this hook only returns `{ locate, locating }`, taking `onSuccess(point)`
 * and `onError(message)` callbacks, so it stays agnostic to what a caller
 * does with the result (LocationSheet.jsx sets local draft state; Give's
 * GiveLocationSheet.jsx commits directly to the store).
 *
 * Direct user request (2026-09-10): raw lat/lng alone used to leave the
 * UI showing a generic "Near me"/"Current location" label forever — real
 * coordinates were captured, but nothing ever turned them into a real,
 * human-readable address. Once a fix (`getCurrentPosition`) resolves, this
 * hook now reverse-geocodes it via the existing `GET /api/geocode/reverse`
 * endpoint (`services/geocode.service.js`, already used by the business
 * self-registration address picker) and passes the resolved `label`
 * ("Kruisweg 70, 2011 LE Haarlem", degrading to street+city, then just
 * city, per that service's own fallback ladder) alongside `lat`/`lng` to
 * `onSuccess`. This step can itself fail (network hiccup hitting our own
 * backend, separate from the geolocation permission grant itself) — that
 * failure is swallowed, not surfaced as a location error: the real
 * coordinates are still genuinely valid and used for distance/results
 * either way, `label` is just `null` so the caller falls back to its own
 * generic text instead of the request hanging or a real, successful
 * geolocation grant being reported as an error.
 */
import { useCallback, useRef, useState } from 'react';
import { geocodeApi } from '@/services/api';

const STUCK_TIMEOUT_MS = 22_000;
const GEOLOCATION_TIMEOUT_MS = 20_000;
const MAX_AGE_MS = 5 * 60_000;

export function useGeolocation({ onSuccess, onError }) {
  const [locating, setLocating] = useState(false);
  const settledRef = useRef(false);

  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      onError?.('Location services are not available on this device, keeping your previous location.');
      return;
    }
    if (!window.isSecureContext) {
      onError?.("This page isn't loaded securely, so your browser won't share your location here.");
      return;
    }

    setLocating(true);
    settledRef.current = false;

    const stuckTimer = setTimeout(() => {
      if (settledRef.current) return;
      settledRef.current = true;
      setLocating(false);
      onError?.("Couldn't determine your location right now, keeping your previous location.");
    }, STUCK_TIMEOUT_MS);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (settledRef.current) return;
        settledRef.current = true;
        clearTimeout(stuckTimer);
        const { latitude: lat, longitude: lng } = position.coords;
        let label = null;
        try {
          const res = await geocodeApi.reverse(lat, lng);
          label = res.data?.label ?? null;
        } catch {
          // Real coordinates are still valid — see this hook's own header
          // comment. Caller falls back to its own generic label.
        }
        setLocating(false);
        onSuccess?.({ lat, lng, label });
      },
      (error) => {
        if (settledRef.current) return;
        settledRef.current = true;
        clearTimeout(stuckTimer);
        setLocating(false);
        if (error.code === error.PERMISSION_DENIED) {
          onError?.('Location permission was denied, keeping your previous location.');
        } else if (error.code === error.TIMEOUT) {
          onError?.("Couldn't get your location in time, keeping your previous location. Try again.");
        } else {
          onError?.("Couldn't determine your location right now, keeping your previous location.");
        }
      },
      { enableHighAccuracy: true, timeout: GEOLOCATION_TIMEOUT_MS, maximumAge: MAX_AGE_MS }
    );
  }, [onSuccess, onError]);

  return { locate, locating };
}
