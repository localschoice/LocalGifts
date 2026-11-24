'use client';

import { useAuth } from '@/lib/auth/AuthProvider';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useRedeemPinStore, isRedeemPinSessionValid } from '@/stores/redeemPinStore';

/**
 * The Redeem area's own alternative-auth resolution (Phase 4, TASK 14) —
 * mirrors BACKEND/middleware/requireRedeemAccess.js's dual-auth model
 * directly: a full Supabase partner session takes priority when present
 * (an Owner/Manager/Staff visiting /redeem while logged in normally always
 * redeems as themselves, never as a leftover PIN session on the same
 * device); otherwise a stored Redeem PIN session is used if one is valid;
 * otherwise there's no way to act yet.
 *
 * @returns {
 *   | { mode: 'loading' }
 *   | { mode: 'full', locationId: string|null, authHeaders: {} }
 *   | { mode: 'pin', locationId: string, authHeaders: { Authorization: string } }
 *   | { mode: 'none' }
 * }
 */
export function useRedeemAuth() {
  const { session, loading: authLoading } = useAuth();
  const pin = useRedeemPinStore();
  // ⚠️ enabled: !!session is load-bearing, not cosmetic — a REAL bug was
  // found and fixed here (see useLocations.js's own doc comment on
  // useLocationsQuery for the full incident): calling this unconditionally
  // fires GET /api/business/locations with no auth token whenever there's
  // no session, the backend 401s, and api.ts's global response
  // interceptor hard-redirects the ENTIRE browser to /sign-in on ANY 401
  // anywhere in the app — silently defeating this whole hook's purpose
  // (reachable Redeem-PIN entry with no account) before it could ever
  // render. Confirmed live: reproducible on any browser that ever had a
  // full session before, not a rare edge case.
  const { locationId: fullLocationId } = useCurrentLocation({ enabled: !!session });

  if (authLoading) return { mode: 'loading' };

  if (session) {
    // A real Supabase session always wins over any stored PIN session on
    // this device — the interceptor in src/services/api.ts already
    // attaches this session's Bearer token to every request on its own,
    // so no explicit header is needed here.
    return { mode: 'full', locationId: fullLocationId, authHeaders: {} };
  }

  if (isRedeemPinSessionValid(pin)) {
    return { mode: 'pin', locationId: pin.locationId, authHeaders: { Authorization: `Bearer ${pin.token}` } };
  }

  return { mode: 'none' };
}
